"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ACCESS_DENIED_MESSAGE, requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { computeProjectBoqAllowance } from "@/lib/boq";
import { prisma } from "@/lib/db";
import { nextDocNo } from "@/lib/doc-number";
import { notifyRoles } from "@/lib/notifications";
import { canAccessProject } from "@/lib/project-access";

function calcInvoiceVat(amount: number, vatRatePercent: number) {
  const rate = Math.max(0, vatRatePercent) / 100;
  const vatAmount = rate > 0 ? Math.round(amount - amount / (1 + rate)) : 0;
  return { vatRate: rate, vatAmount };
}

function revalidateProcurement(projectId?: string | null) {
  revalidatePath("/procurement");
  revalidatePath("/warehouse");
  revalidatePath("/");
  if (projectId) revalidatePath(`/projects/${projectId}`);
}

const supplierSchema = z.object({
  name: z.string().trim().min(2, "Tên nhà cung cấp tối thiểu 2 ký tự"),
  brandSpecialty: z.string().optional(),
  phone: z.string().optional(),
  paymentTerms: z.string().optional(),
  leadTimeDays: z.coerce.number().int().min(0).max(365).default(7),
});

export async function createSupplierAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "WAREHOUSE"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };

  const parsed = supplierSchema.safeParse({
    name: formData.get("name"),
    brandSpecialty: formData.get("brandSpecialty") || undefined,
    phone: formData.get("phone") || undefined,
    paymentTerms: formData.get("paymentTerms") || undefined,
    leadTimeDays: formData.get("leadTimeDays") || 7,
  });
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Dữ liệu NCC không hợp lệ" };
  }
  const d = parsed.data;
  const code = await nextDocNo(prisma, "NCC", { includeYear: false, padStart: 3 });
  const supplier = await prisma.supplier.create({
    data: {
      code,
      name: d.name,
      brandSpecialty: d.brandSpecialty?.trim() || null,
      phone: d.phone?.trim() || null,
      paymentTerms: d.paymentTerms?.trim() || null,
      leadTimeDays: d.leadTimeDays,
    },
  });
  await writeAudit({
    actor: user,
    action: "SUPPLIER_CREATED",
    entityType: "SUPPLIER",
    entityId: supplier.id,
    summary: `${user.name} thêm nhà cung cấp ${code} — ${supplier.name}`,
  });
  revalidateProcurement();
  return { ok: true as const };
}

const mrLineSchema = z.object({
  itemId: z.string().min(1, "Chọn vật tư"),
  qty: z.coerce.number().positive("Số lượng phải > 0"),
});

const mrSchema = z.object({
  projectId: z.string().min(1, "Chọn dự án"),
  requestType: z.enum(["ISSUE_FROM_STOCK", "PURCHASE"]),
  neededDate: z.string().optional(),
  linesJson: z.string().min(2, "Thêm ít nhất 1 dòng vật tư"),
});

export async function createMaterialRequestAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "DESIGN", "PM_SITE", "WAREHOUSE"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };

  const parsed = mrSchema.safeParse({
    projectId: formData.get("projectId"),
    requestType: formData.get("requestType"),
    neededDate: formData.get("neededDate") || undefined,
    linesJson: formData.get("linesJson"),
  });
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Dữ liệu yêu cầu vật tư không hợp lệ" };
  }
  const d = parsed.data;
  if (!(await canAccessProject(user, d.projectId))) {
    return { ok: false as const, error: "Bạn chưa được phân công vào dự án này." };
  }
  let rawLines: unknown;
  try {
    rawLines = JSON.parse(d.linesJson);
  } catch {
    return { ok: false as const, error: "Danh sách vật tư không hợp lệ" };
  }
  const linesParsed = z.array(mrLineSchema).min(1, "Thêm ít nhất 1 dòng vật tư").safeParse(rawLines);
  if (!linesParsed.success) {
    return { ok: false as const, error: linesParsed.error.issues[0]?.message ?? "Dòng vật tư không hợp lệ" };
  }
  const lines = linesParsed.data;

  let neededDate: Date | null = null;
  if (d.neededDate) {
    neededDate = new Date(d.neededDate);
    if (Number.isNaN(neededDate.getTime())) {
      return { ok: false as const, error: "Ngày cần hàng không hợp lệ" };
    }
  }

  const itemIds = Array.from(new Set(lines.map((l) => l.itemId)));
  const items = await prisma.item.findMany({
    where: { id: { in: itemIds } },
    include: { kitComponents: true },
  });
  const itemById = new Map(items.map((i) => [i.id, i]));
  for (const line of lines) {
    if (!itemById.has(line.itemId)) return { ok: false as const, error: "Không tìm thấy vật tư trong danh mục" };
  }

  const allowance = await computeProjectBoqAllowance(prisma, d.projectId);
  const boqRemainingByItem = new Map(allowance.rows.map((r) => [r.itemId, Math.max(0, r.remainingBaseQty)]));
  // Cộng dồn nhu cầu theo từng SKU (và rã Kit thành phần) để so định mức BOQ chính xác
  const requestedByItem = new Map<string, number>();
  for (const line of lines) {
    const item = itemById.get(line.itemId)!;
    if (item.itemType === "KIT" && item.kitComponents.length > 0) {
      for (const kc of item.kitComponents) {
        requestedByItem.set(
          kc.componentItemId,
          (requestedByItem.get(kc.componentItemId) ?? 0) + line.qty * kc.quantityPerKit
        );
      }
    } else {
      requestedByItem.set(item.id, (requestedByItem.get(item.id) ?? 0) + line.qty);
    }
  }
  const overBoq =
    allowance.hasBoq &&
    Array.from(requestedByItem.entries()).some(
      ([itemId, qty]) => qty > (boqRemainingByItem.get(itemId) ?? 0) + 0.0001
    );

  let mrNo = "";
  await prisma.$transaction(async (tx) => {
    mrNo = await nextDocNo(tx, "MR");
    const mr = await tx.materialRequest.create({
      data: {
        mrNo,
        projectId: d.projectId,
        requestedBy: user.name,
        neededDate,
        requestType: d.requestType,
        status: "PENDING_APPROVAL",
        overBoqFlag: overBoq,
        lines: {
          create: lines.map((l) => {
            const item = itemById.get(l.itemId)!;
            return {
              itemId: l.itemId,
              requestedQty: l.qty,
              uom: item.baseUom,
              baseQty: l.qty,
              boqAllowedBaseQty: boqRemainingByItem.get(l.itemId) ?? 0,
            };
          }),
        },
      },
    });
    await writeAudit(
      {
        actor: user,
        action: "MATERIAL_REQUEST_CREATED",
        entityType: "MATERIAL_REQUEST",
        entityId: mr.id,
        projectId: d.projectId,
        summary: `${user.name} tạo yêu cầu vật tư ${mrNo} (${lines.length} dòng)${overBoq ? " — CẢNH BÁO vượt định mức BOQ" : ""}`,
        metadata: { mrNo, lines: lines.length, overBoq, requestType: d.requestType },
      },
      tx
    );
  });

  revalidateProcurement(d.projectId);
  return { ok: true as const, message: `Đã tạo yêu cầu vật tư ${mrNo}${overBoq ? " (cảnh báo vượt định mức BOQ)" : ""}` };
}

const poLineSchema = z.object({
  itemId: z.string().min(1, "Chọn vật tư"),
  qty: z.coerce.number().positive("Số lượng phải > 0"),
  unitPrice: z.coerce.number().min(0, "Đơn giá không được âm"),
});

const poSchema = z.object({
  supplierId: z.string().min(1, "Chọn nhà cung cấp"),
  projectId: z.string().optional(),
  materialRequestId: z.string().optional(),
  expectedDeliveryDate: z.string().optional(),
  linesJson: z.string().min(2, "Thêm ít nhất 1 dòng vật tư"),
});

export async function createPurchaseOrderAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "WAREHOUSE"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };

  const parsed = poSchema.safeParse({
    supplierId: formData.get("supplierId"),
    projectId: formData.get("projectId") || undefined,
    materialRequestId: formData.get("materialRequestId") || undefined,
    expectedDeliveryDate: formData.get("expectedDeliveryDate") || undefined,
    linesJson: formData.get("linesJson"),
  });
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Dữ liệu đơn mua hàng không hợp lệ" };
  }
  const d = parsed.data;
  if (d.projectId && !(await canAccessProject(user, d.projectId))) {
    return { ok: false as const, error: "Bạn chưa được phân công vào dự án này." };
  }
  let rawLines: unknown;
  try {
    rawLines = JSON.parse(d.linesJson);
  } catch {
    return { ok: false as const, error: "Danh sách hàng hóa không hợp lệ" };
  }
  const linesParsed = z.array(poLineSchema).min(1, "Thêm ít nhất 1 dòng vật tư").safeParse(rawLines);
  if (!linesParsed.success) {
    return { ok: false as const, error: linesParsed.error.issues[0]?.message ?? "Dòng hàng hóa không hợp lệ" };
  }
  const lines = linesParsed.data;
  let expectedDeliveryDate: Date | null = null;
  if (d.expectedDeliveryDate) {
    expectedDeliveryDate = new Date(d.expectedDeliveryDate);
    if (Number.isNaN(expectedDeliveryDate.getTime())) {
      return { ok: false as const, error: "Ngày giao dự kiến không hợp lệ" };
    }
  }

  const [supplier, items] = await Promise.all([
    prisma.supplier.findUnique({ where: { id: d.supplierId } }),
    prisma.item.findMany({ where: { id: { in: Array.from(new Set(lines.map((l) => l.itemId))) } } }),
  ]);
  if (!supplier) return { ok: false as const, error: "Không tìm thấy nhà cung cấp" };
  if (items.length === 0) return { ok: false as const, error: "Không tìm thấy vật tư trong danh mục" };
  const itemById = new Map(items.map((i) => [i.id, i]));
  for (const line of lines) {
    if (!itemById.has(line.itemId)) return { ok: false as const, error: "Không tìm thấy vật tư trong danh mục" };
  }
  let effectiveProjectId: string | null = d.projectId || null;
  if (d.materialRequestId) {
    const mr = await prisma.materialRequest.findUnique({ where: { id: d.materialRequestId } });
    if (!mr) return { ok: false as const, error: "Không tìm thấy yêu cầu vật tư" };
    if (mr.status === "FULFILLED") {
      return { ok: false as const, error: "Yêu cầu vật tư này đã được đáp ứng đủ (FULFILLED)" };
    }
    if (d.projectId && mr.projectId !== d.projectId) {
      return { ok: false as const, error: "Yêu cầu vật tư không thuộc dự án đã chọn" };
    }
    if (!effectiveProjectId) effectiveProjectId = mr.projectId;
  }
  if (effectiveProjectId && !(await canAccessProject(user, effectiveProjectId))) {
    return { ok: false as const, error: "Bạn chưa được phân công vào dự án này." };
  }

  const totalAmount = lines.reduce((sum, l) => sum + l.qty * l.unitPrice, 0);
  let poNo = "";
  await prisma.$transaction(async (tx) => {
    poNo = await nextDocNo(tx, "PO");
    const po = await tx.purchaseOrder.create({
      data: {
        poNo,
        supplierId: d.supplierId,
        projectId: effectiveProjectId,
        materialRequestId: d.materialRequestId || null,
        status: "SENT",
        expectedDeliveryDate,
        totalAmount,
        lines: {
          create: lines.map((l) => ({
            itemId: l.itemId,
            qty: l.qty,
            uom: itemById.get(l.itemId)!.baseUom,
            baseQty: l.qty,
            unitPrice: l.unitPrice,
          })),
        },
      },
    });
    if (d.materialRequestId) {
      await tx.materialRequest.update({
        where: { id: d.materialRequestId },
        data: { status: "APPROVED" },
      });
    }
    await writeAudit(
      {
        actor: user,
        action: "PURCHASE_ORDER_CREATED",
        entityType: "PURCHASE_ORDER",
        entityId: po.id,
        projectId: effectiveProjectId,
        summary: `${user.name} tạo đơn mua hàng ${poNo} — ${supplier.name}, ${lines.length} dòng, ${Math.round(totalAmount).toLocaleString("vi-VN")} đ`,
        metadata: { poNo, supplier: supplier.name, totalAmount, lines: lines.length },
      },
      tx
    );
  });

  revalidateProcurement(effectiveProjectId);
  return { ok: true as const, message: `Đã tạo đơn mua hàng ${poNo} — ${Math.round(totalAmount).toLocaleString("vi-VN")} đ` };
}

export async function receivePurchaseOrderAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "WAREHOUSE"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };

  const poId = String(formData.get("poId") ?? "");
  const warehouseId = String(formData.get("warehouseId") ?? "");
  if (!poId || !warehouseId) return { ok: false as const, error: "Thiếu đơn mua hàng hoặc kho nhận" };

  const po = await prisma.purchaseOrder.findUnique({
    where: { id: poId },
    include: { lines: { include: { item: true } }, supplier: true },
  });
  if (!po) return { ok: false as const, error: "Không tìm thấy đơn mua hàng" };
  if (po.status === "RECEIVED" || po.status === "CLOSED") {
    return { ok: false as const, error: "Đơn mua hàng đã nhập kho đủ" };
  }
  const warehouse = await prisma.warehouse.findUnique({ where: { id: warehouseId } });
  if (!warehouse) return { ok: false as const, error: "Không tìm thấy kho nhận" };
  const pendingLines = po.lines
    .map((line) => ({ line, remaining: line.baseQty - line.receivedBaseQty }))
    .filter((x) => x.remaining > 0.0001);
  if (pendingLines.length === 0) {
    return { ok: false as const, error: "Không còn dòng nào chờ nhập kho" };
  }

  let docNo = "";
  try {
    await prisma.$transaction(async (tx) => {
      const claimed = await tx.purchaseOrder.updateMany({
        where: { id: po.id, status: { in: ["DRAFT", "SENT", "PARTIAL_RECEIVED"] } },
        data: { status: "RECEIVED" },
      });
      if (claimed.count !== 1) throw new Error("Đơn mua hàng đã được xử lý");

      docNo = await nextDocNo(tx, "NK");
      const totalCost = pendingLines.reduce((s, x) => s + x.remaining * x.line.unitPrice, 0);
      await tx.stockMovement.create({
        data: {
          docNo,
          movementType: "GRN_PO",
          toWarehouseId: warehouseId,
          projectId: po.projectId,
          referenceDocNo: po.poNo,
          status: "POSTED",
          createdBy: user.name,
          notes: `Nhập kho theo PO ${po.poNo} — NCC ${po.supplier.name}`,
          lines: {
            create: pendingLines.map(({ line, remaining }) => ({
              itemId: line.itemId,
              inputQty: remaining,
              inputUom: line.uom,
              baseQty: remaining,
              unitCostAtPosting: line.unitPrice,
              totalCost: remaining * line.unitPrice,
            })),
          },
        },
      });

      for (const { line, remaining } of pendingLines) {
        const existing = await tx.stockBalance.findFirst({
          where: { warehouseId, itemId: line.itemId, projectId: null },
        });
        if (existing) {
          await tx.stockBalance.update({
            where: { id: existing.id },
            data: { onHandBaseQty: { increment: remaining } },
          });
        } else {
          await tx.stockBalance.create({
            data: { warehouseId, itemId: line.itemId, onHandBaseQty: remaining },
          });
        }
        await tx.purchaseOrderLine.update({
          where: { id: line.id },
          data: { receivedBaseQty: line.qty },
        });
      }

      if (po.materialRequestId) {
        const openPoCount = await tx.purchaseOrder.count({
          where: { materialRequestId: po.materialRequestId, status: { notIn: ["RECEIVED", "CLOSED"] } },
        });
        if (openPoCount === 0) {
          await tx.materialRequest.update({
            where: { id: po.materialRequestId },
            data: { status: "FULFILLED" },
          });
        }
      }

      await writeAudit(
        {
          actor: user,
          action: "PURCHASE_ORDER_RECEIVED",
          entityType: "STOCK_MOVEMENT",
          entityId: po.id,
          projectId: po.projectId,
          summary: `${user.name} nhập kho theo PO ${po.poNo} → ${warehouse.code} (phiếu ${docNo}, ${pendingLines.length} dòng, ${Math.round(totalCost).toLocaleString("vi-VN")} đ)`,
          metadata: { poNo: po.poNo, docNo, warehouse: warehouse.code, lines: pendingLines.length, totalCost },
        },
        tx
      );
    });
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Không nhập kho được theo PO" };
  }

  revalidateProcurement(po.projectId);
  return { ok: true as const, message: `Đã nhập kho theo PO ${po.poNo} — phiếu ${docNo}` };
}

const partialLineSchema = z.object({
  lineId: z.string().min(1),
  qty: z.coerce.number().positive("Số lượng nhập phải > 0"),
});

export async function receivePurchaseOrderPartialAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "WAREHOUSE"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };

  const poId = String(formData.get("poId") ?? "");
  const warehouseId = String(formData.get("warehouseId") ?? "");
  const linesJson = String(formData.get("linesJson") ?? "");
  if (!poId || !warehouseId) return { ok: false as const, error: "Thiếu đơn mua hàng hoặc kho nhận" };

  let rawLines: unknown;
  try {
    rawLines = JSON.parse(linesJson);
  } catch {
    return { ok: false as const, error: "Danh sách nhập kho không hợp lệ" };
  }
  const parsedLines = z.array(partialLineSchema).min(1, "Nhập ít nhất 1 dòng số lượng > 0").safeParse(rawLines);
  if (!parsedLines.success) {
    return { ok: false as const, error: parsedLines.error.issues[0]?.message ?? "Dòng nhập kho không hợp lệ" };
  }

  const [po, warehouse] = await Promise.all([
    prisma.purchaseOrder.findUnique({
      where: { id: poId },
      include: { lines: { include: { item: true } }, supplier: true },
    }),
    prisma.warehouse.findUnique({ where: { id: warehouseId } }),
  ]);
  if (!po) return { ok: false as const, error: "Không tìm thấy đơn mua hàng" };
  if (po.status === "RECEIVED" || po.status === "CLOSED") {
    return { ok: false as const, error: "Đơn mua hàng đã nhập kho đủ" };
  }
  if (!warehouse) return { ok: false as const, error: "Không tìm thấy kho nhận" };

  const lineById = new Map(po.lines.map((l) => [l.id, l]));
  const receiveBatch: Array<{ line: (typeof po.lines)[number]; qty: number }> = [];
  for (const input of parsedLines.data) {
    const line = lineById.get(input.lineId);
    if (!line) return { ok: false as const, error: "Dòng hàng không thuộc đơn mua hàng này" };
    const remaining = line.baseQty - line.receivedBaseQty;
    if (input.qty > remaining + 0.0001) {
      return {
        ok: false as const,
        error: `Số lượng nhập vượt số còn lại của ${line.item.sku} (còn ${Math.max(0, remaining)})`,
      };
    }
    receiveBatch.push({ line, qty: input.qty });
  }

  let docNo = "";
  let fullyReceived = false;
  try {
    await prisma.$transaction(async (tx) => {
      const claimed = await tx.purchaseOrder.updateMany({
        where: { id: po.id, status: { in: ["DRAFT", "SENT", "PARTIAL_RECEIVED"] } },
        data: { status: "PARTIAL_RECEIVED" },
      });
      if (claimed.count !== 1) throw new Error("Đơn mua hàng đã được xử lý");

      docNo = await nextDocNo(tx, "NK");
      await tx.stockMovement.create({
        data: {
          docNo,
          movementType: "GRN_PO",
          toWarehouseId: warehouseId,
          projectId: po.projectId,
          referenceDocNo: po.poNo,
          status: "POSTED",
          createdBy: user.name,
          notes: `Nhập kho một phần theo PO ${po.poNo} — NCC ${po.supplier.name}`,
          lines: {
            create: receiveBatch.map(({ line, qty }) => ({
              itemId: line.itemId,
              inputQty: qty,
              inputUom: line.uom,
              baseQty: qty,
              unitCostAtPosting: line.unitPrice,
              totalCost: qty * line.unitPrice,
            })),
          },
        },
      });

      for (const { line, qty } of receiveBatch) {
        const existing = await tx.stockBalance.findFirst({
          where: { warehouseId, itemId: line.itemId, projectId: null },
        });
        if (existing) {
          await tx.stockBalance.update({
            where: { id: existing.id },
            data: { onHandBaseQty: { increment: qty } },
          });
        } else {
          await tx.stockBalance.create({
            data: { warehouseId, itemId: line.itemId, onHandBaseQty: qty },
          });
        }
        await tx.purchaseOrderLine.update({
          where: { id: line.id },
          data: { receivedBaseQty: { increment: qty } },
        });
      }

      const updatedLines = await tx.purchaseOrderLine.findMany({ where: { poId: po.id } });
      fullyReceived = updatedLines.every((l) => l.baseQty - l.receivedBaseQty <= 0.0001);
      await tx.purchaseOrder.update({
        where: { id: po.id },
        data: { status: fullyReceived ? "RECEIVED" : "PARTIAL_RECEIVED" },
      });

      if (fullyReceived && po.materialRequestId) {
        const openPoCount = await tx.purchaseOrder.count({
          where: { materialRequestId: po.materialRequestId, status: { notIn: ["RECEIVED", "CLOSED"] } },
        });
        if (openPoCount === 0) {
          await tx.materialRequest.update({
            where: { id: po.materialRequestId },
            data: { status: "FULFILLED" },
          });
        }
      }

      await writeAudit(
        {
          actor: user,
          action: "PURCHASE_ORDER_RECEIVED_PARTIAL",
          entityType: "STOCK_MOVEMENT",
          entityId: po.id,
          projectId: po.projectId,
          summary: `${user.name} nhập kho ${fullyReceived ? "đủ" : "một phần"} theo PO ${po.poNo} → ${warehouse.code} (phiếu ${docNo}, ${receiveBatch.length} dòng)`,
          metadata: {
            poNo: po.poNo,
            docNo,
            warehouse: warehouse.code,
            fullyReceived,
            lines: receiveBatch.map(({ line, qty }) => ({ sku: line.item.sku, qty })),
          },
        },
        tx
      );
    });
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Không nhập kho được theo PO" };
  }

  revalidateProcurement(po.projectId);
  return {
    ok: true as const,
    message: `Đã nhập ${fullyReceived ? "đủ" : "một phần"} PO ${po.poNo} — phiếu ${docNo}`,
  };
}

const supplierInvoiceSchema = z.object({
  supplierId: z.string().min(1, "Chọn nhà cung cấp"),
  poId: z.string().optional(),
  projectId: z.string().optional(),
  invoiceNo: z.string().trim().min(2, "Nhập số hóa đơn/NCC").max(60),
  amount: z.coerce.number().positive("Số tiền hóa đơn phải > 0"),
  vatRate: z.coerce.number().min(0).max(30).default(0),
  dueDate: z.string().optional(),
  notes: z.string().optional(),
});

export async function createSupplierInvoiceAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "WAREHOUSE", "ACCOUNTING"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };

  const parsed = supplierInvoiceSchema.safeParse({
    supplierId: formData.get("supplierId"),
    poId: formData.get("poId") || undefined,
    projectId: formData.get("projectId") || undefined,
    invoiceNo: formData.get("invoiceNo"),
    amount: formData.get("amount"),
    vatRate: formData.get("vatRate") ?? 0,
    dueDate: formData.get("dueDate") || undefined,
    notes: formData.get("notes") || undefined,
  });
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Dữ liệu công nợ NCC không hợp lệ" };
  }
  const d = parsed.data;
  if (d.projectId && !(await canAccessProject(user, d.projectId))) {
    return { ok: false as const, error: "Bạn chưa được phân công vào dự án này." };
  }
  const supplier = await prisma.supplier.findUnique({ where: { id: d.supplierId } });
  if (!supplier) return { ok: false as const, error: "Không tìm thấy nhà cung cấp" };
  let poProjectId: string | null = null;
  if (d.poId) {
    const po = await prisma.purchaseOrder.findUnique({ where: { id: d.poId } });
    if (!po || po.supplierId !== d.supplierId) {
      return { ok: false as const, error: "Đơn mua hàng không thuộc nhà cung cấp đã chọn" };
    }
    if (d.projectId && po.projectId && po.projectId !== d.projectId) {
      return { ok: false as const, error: "Đơn mua hàng thuộc dự án khác với dự án đã chọn" };
    }
    poProjectId = po.projectId;
  }
  const effectiveProjectId = d.projectId || poProjectId || null;
  let dueDate: Date | null = null;
  if (d.dueDate) {
    dueDate = new Date(d.dueDate);
    if (Number.isNaN(dueDate.getTime())) {
      return { ok: false as const, error: "Hạn thanh toán không hợp lệ" };
    }
  }
  const vat = calcInvoiceVat(d.amount, d.vatRate);
  try {
    const invoice = await prisma.purchaseInvoice.create({
      data: {
        invoiceNo: d.invoiceNo,
        supplierId: d.supplierId,
        poId: d.poId || null,
        projectId: effectiveProjectId,
        amount: d.amount,
        vatRate: vat.vatRate,
        vatAmount: vat.vatAmount,
        dueDate,
        notes: d.notes?.trim() || null,
        status: "UNPAID",
        createdBy: user.name,
      },
    });
    await writeAudit({
      actor: user,
      action: "SUPPLIER_INVOICE_CREATED",
      entityType: "PURCHASE_INVOICE",
      entityId: invoice.id,
      projectId: effectiveProjectId,
      summary: `${user.name} ghi nhận công nợ NCC ${supplier.name} — HĐ ${invoice.invoiceNo}: ${Math.round(d.amount).toLocaleString("vi-VN")} đ`,
      metadata: { invoiceNo: d.invoiceNo, supplier: supplier.name, amount: d.amount, vatAmount: vat.vatAmount, poId: d.poId ?? null },
    });
    await notifyRoles(["ACCOUNTING"], {
      title: `Hóa đơn NCC ${d.invoiceNo} mới`,
      message: `${supplier.name} — ${Math.round(d.amount).toLocaleString("vi-VN")} đ${vat.vatAmount > 0 ? ` (VAT ${Math.round(vat.vatAmount).toLocaleString("vi-VN")} đ)` : ""}. Hạn thanh toán cần theo dõi.`,
      link: `/reports?tab=ap&q=${encodeURIComponent(d.invoiceNo)}`,
      level: "INFO",
    });
    revalidateProcurement(effectiveProjectId);
    return { ok: true as const, message: `Đã ghi nhận hóa đơn NCC ${d.invoiceNo} — ${Math.round(d.amount).toLocaleString("vi-VN")} đ` };
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") {
      return { ok: false as const, error: "Số hóa đơn đã tồn tại trong hệ thống" };
    }
    throw error;
  }
}

export async function paySupplierInvoiceAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "ACCOUNTING"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };

  const parsed = z
    .object({ invoiceId: z.string().min(1), amount: z.coerce.number().positive("Số tiền thanh toán phải > 0") })
    .safeParse({ invoiceId: formData.get("invoiceId"), amount: formData.get("amount") });
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Dữ liệu thanh toán không hợp lệ" };
  }
  const d = parsed.data;
  const invoice = await prisma.purchaseInvoice.findUnique({
    where: { id: d.invoiceId },
    include: { supplier: true, po: { select: { projectId: true } } },
  });
  if (!invoice) return { ok: false as const, error: "Không tìm thấy hóa đơn NCC" };
  // Dòng tiền dự án: ưu tiên dự án của hóa đơn, nếu không có thì lấy theo PO liên kết
  const effectiveProjectId = invoice.projectId ?? invoice.po?.projectId ?? null;
  const outstanding = Math.round((invoice.amount - invoice.paidAmount) * 100) / 100;
  if (outstanding <= 0.009) return { ok: false as const, error: "Hóa đơn đã thanh toán đủ" };
  if (d.amount > outstanding + 0.01) {
    return {
      ok: false as const,
      error: `Số tiền thanh toán vượt công nợ còn lại (${Math.round(outstanding).toLocaleString("vi-VN")} đ)`,
    };
  }

  let paymentNo = "";
  let cashPaymentNo = "";
  let newStatus = "PARTIAL_PAID";
  try {
    await prisma.$transaction(async (tx) => {
      const paid = Math.min(invoice.amount, invoice.paidAmount + d.amount);
      const status = paid >= invoice.amount - 0.01 ? "PAID" : "PARTIAL_PAID";
      const updated = await tx.purchaseInvoice.updateMany({
        where: { id: invoice.id, paidAmount: invoice.paidAmount },
        data: { paidAmount: paid, status },
      });
      if (updated.count !== 1) throw new Error("Hóa đơn vừa được thanh toán bởi giao dịch khác, vui lòng thử lại");
      paymentNo = await nextDocNo(tx, "SPAY");
      await tx.supplierPayment.create({
        data: { paymentNo, invoiceId: invoice.id, amount: d.amount, note: `Thanh toán NCC ${invoice.supplier.name} — HĐ ${invoice.invoiceNo}`, createdBy: user.name },
      });
      if (effectiveProjectId) {
        // Ghi nhận dòng tiền chi thực tế (OUTBOUND_AP) vào dự án để P&L/cashflow khớp
        cashPaymentNo = await nextDocNo(tx, "PC");
        await tx.payment.create({
          data: {
            paymentNo: cashPaymentNo,
            direction: "OUTBOUND_AP",
            projectId: effectiveProjectId,
            targetType: "SUPPLIER",
            targetName: invoice.supplier.name,
            referenceDocNo: paymentNo,
            amount: d.amount,
            paymentDate: new Date(),
            notes: `Thanh toán NCC ${invoice.supplier.name} — HĐ ${invoice.invoiceNo} (${paymentNo})`,
          },
        });
      }
      await writeAudit(
        {
          actor: user,
          action: "SUPPLIER_INVOICE_PAID",
          entityType: "PURCHASE_INVOICE",
          entityId: invoice.id,
          projectId: effectiveProjectId,
          summary: `${user.name} thanh toán NCC ${invoice.supplier.name} ${Math.round(d.amount).toLocaleString("vi-VN")} đ cho HĐ ${invoice.invoiceNo} (phiếu ${paymentNo}${cashPaymentNo ? `, dòng tiền ${cashPaymentNo}` : ""})`,
          metadata: { invoiceNo: invoice.invoiceNo, amount: d.amount, paymentNo, cashPaymentNo: cashPaymentNo || null, status, projectId: effectiveProjectId },
        },
        tx
      );
      newStatus = status;
    });
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Không thanh toán được hóa đơn NCC" };
  }

  revalidateProcurement(invoice.projectId ?? effectiveProjectId);
  return {
    ok: true as const,
    message: `Đã thanh toán ${Math.round(d.amount).toLocaleString("vi-VN")} đ cho HĐ ${invoice.invoiceNo} (phiếu ${paymentNo}) — ${newStatus === "PAID" ? "đã tất toán" : "còn nợ"}`,
  };
}

export async function voidSupplierPaymentAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "ACCOUNTING"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { ok: false as const, error: "Thiếu phiếu thanh toán NCC cần huỷ" };
  let resultInfo: {
    paymentNo: string;
    invoiceNo: string;
    newStatus: string;
    effectiveProjectId: string | null;
  } | null = null;
  try {
    await prisma.$transaction(async (tx) => {
      const sp = await tx.supplierPayment.findUnique({
        where: { id },
        include: {
          invoice: {
            include: { supplier: true, po: { select: { projectId: true } } },
          },
        },
      });
      if (!sp) throw new Error("Không tìm thấy phiếu thanh toán NCC");
      const invoice = sp.invoice;
      const effectiveProjectId = invoice.projectId ?? invoice.po?.projectId ?? null;
      if (effectiveProjectId && !(await canAccessProject(user, effectiveProjectId))) {
        throw new Error("Bạn chưa được phân công vào dự án này.");
      }
      const linkedPaymentWhere = {
        referenceDocNo: sp.paymentNo,
        direction: "OUTBOUND_AP",
        targetType: "SUPPLIER",
        ...(effectiveProjectId ? { projectId: effectiveProjectId } : {}),
      };
      const reconciledCount = await tx.payment.count({
        where: { ...linkedPaymentWhere, reconciledAt: { not: null } },
      });
      if (reconciledCount > 0) {
        throw new Error(
          `Phiếu dòng tiền ${sp.paymentNo} đã đối chiếu ngân hàng — hãy bỏ đối chiếu tại Báo cáo trước khi huỷ.`
        );
      }

      const deletedSp = await tx.supplierPayment.deleteMany({ where: { id: sp.id } });
      if (deletedSp.count !== 1) {
        throw new Error("Phiếu thanh toán vừa được xử lý bởi giao dịch khác");
      }

      const newPaid = Math.max(0, Math.round((invoice.paidAmount - sp.amount) * 100) / 100);
      const newStatus =
        newPaid >= invoice.amount - 0.01 ? "PAID" : newPaid > 0.009 ? "PARTIAL_PAID" : "UNPAID";
      const updatedInv = await tx.purchaseInvoice.updateMany({
        where: { id: invoice.id, paidAmount: invoice.paidAmount },
        data: { paidAmount: newPaid, status: newStatus },
      });
      if (updatedInv.count !== 1) {
        throw new Error("Công nợ hóa đơn vừa thay đổi bởi giao dịch khác, vui lòng thử lại");
      }
      await tx.payment.deleteMany({ where: linkedPaymentWhere });
      await writeAudit(
        {
          actor: user,
          action: "SUPPLIER_PAYMENT_VOIDED",
          entityType: "PURCHASE_INVOICE",
          entityId: invoice.id,
          projectId: effectiveProjectId,
          summary: `${user.name} huỷ phiếu thanh toán ${sp.paymentNo} (${Math.round(sp.amount).toLocaleString("vi-VN")} đ) của HĐ ${invoice.invoiceNo} — công nợ còn ${Math.round(invoice.amount - newPaid).toLocaleString("vi-VN")} đ`,
          metadata: {
            paymentNo: sp.paymentNo,
            invoiceNo: invoice.invoiceNo,
            amount: sp.amount,
            paidBefore: invoice.paidAmount,
            paidAfter: newPaid,
          },
        },
        tx
      );
      resultInfo = {
        paymentNo: sp.paymentNo,
        invoiceNo: invoice.invoiceNo,
        newStatus,
        effectiveProjectId,
      };
    });
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Không huỷ được phiếu thanh toán" };
  }
  const info = resultInfo!;
  revalidateProcurement(info.effectiveProjectId);
  return { ok: true as const, message: `Đã huỷ phiếu thanh toán ${info.paymentNo} — HĐ ${info.invoiceNo} quay lại công nợ ${info.newStatus === "UNPAID" ? "chưa thanh toán" : info.newStatus === "PARTIAL_PAID" ? "thanh toán một phần" : "đã thanh toán"}` };
}

export async function updateSupplierAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "WAREHOUSE"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const parsed = z
    .object({
      id: z.string().min(1, "Thiếu NCC cần sửa"),
      name: z.string().trim().min(2, "Nhập tên nhà cung cấp"),
      brandSpecialty: z.string().trim().optional(),
      phone: z.string().trim().optional(),
      paymentTerms: z.string().trim().optional(),
      leadTimeDays: z.coerce.number().int().min(0).max(365).default(7),
    })
    .safeParse({
      id: formData.get("id"),
      name: formData.get("name"),
      brandSpecialty: formData.get("brandSpecialty") || undefined,
      phone: formData.get("phone") || undefined,
      paymentTerms: formData.get("paymentTerms") || undefined,
      leadTimeDays: formData.get("leadTimeDays") || 7,
    });
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Dữ liệu NCC không hợp lệ" };
  const d = parsed.data;
  const existing = await prisma.supplier.findUnique({ where: { id: d.id } });
  if (!existing) return { ok: false as const, error: "Không tìm thấy nhà cung cấp" };
  await prisma.supplier.update({
    where: { id: existing.id },
    data: {
      name: d.name,
      brandSpecialty: d.brandSpecialty || null,
      phone: d.phone || null,
      paymentTerms: d.paymentTerms || null,
      leadTimeDays: d.leadTimeDays,
    },
  });
  await writeAudit({
    actor: user,
    action: "SUPPLIER_UPDATED",
    entityType: "SUPPLIER",
    entityId: existing.id,
    summary: `${user.name} cập nhật NCC ${existing.code} — ${d.name}`,
    metadata: { code: existing.code, before: { name: existing.name, phone: existing.phone, leadTimeDays: existing.leadTimeDays }, after: { name: d.name, phone: d.phone, leadTimeDays: d.leadTimeDays } },
  });
  revalidateProcurement();
  return { ok: true as const };
}

export async function deleteSupplierAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "WAREHOUSE"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { ok: false as const, error: "Thiếu NCC cần xoá" };
  const existing = await prisma.supplier.findUnique({ where: { id } });
  if (!existing) return { ok: false as const, error: "Không tìm thấy nhà cung cấp" };
  const [pos, invoices] = await Promise.all([
    prisma.purchaseOrder.count({ where: { supplierId: id } }),
    prisma.purchaseInvoice.count({ where: { supplierId: id } }),
  ]);
  if (pos + invoices > 0) {
    return { ok: false as const, error: "Nhà cung cấp đã có đơn mua hàng hoặc hóa đơn nên không thể xoá." };
  }
  await prisma.supplier.delete({ where: { id } });
  await writeAudit({
    actor: user,
    action: "SUPPLIER_DELETED",
    entityType: "SUPPLIER",
    entityId: id,
    summary: `${user.name} xoá NCC ${existing.code} — ${existing.name}`,
    metadata: { code: existing.code, name: existing.name },
  });
  revalidateProcurement();
  return { ok: true as const };
}

export async function updateSupplierInvoiceAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "WAREHOUSE", "ACCOUNTING"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const parsed = z
    .object({
      id: z.string().min(1, "Thiếu hóa đơn cần sửa"),
      invoiceNo: z.string().trim().min(1, "Nhập số hóa đơn").max(60),
      amount: z.coerce.number().positive("Giá trị hóa đơn phải > 0"),
      vatRate: z.coerce.number().min(0).max(30).default(0),
      dueDate: z.string().optional(),
      notes: z.string().trim().optional(),
    })
    .safeParse({
      id: formData.get("id"),
      invoiceNo: formData.get("invoiceNo"),
      amount: formData.get("amount"),
      vatRate: formData.get("vatRate") ?? 0,
      dueDate: formData.get("dueDate") || undefined,
      notes: formData.get("notes") || undefined,
    });
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Dữ liệu hóa đơn không hợp lệ" };
  const d = parsed.data;
  const invoice = await prisma.purchaseInvoice.findUnique({ where: { id: d.id } });
  if (!invoice) return { ok: false as const, error: "Không tìm thấy hóa đơn NCC" };
  if (invoice.paidAmount > 0.009) {
    return { ok: false as const, error: "Hóa đơn đã phát sinh thanh toán nên không thể sửa — hãy tạo điều chỉnh." };
  }
  const duplicate = await prisma.purchaseInvoice.findUnique({ where: { invoiceNo: d.invoiceNo } });
  if (duplicate && duplicate.id !== invoice.id) {
    return { ok: false as const, error: `Số hóa đơn ${d.invoiceNo} đã tồn tại` };
  }
  let dueDate: Date | null = null;
  if (d.dueDate) {
    dueDate = new Date(d.dueDate);
    if (Number.isNaN(dueDate.getTime())) return { ok: false as const, error: "Hạn thanh toán không hợp lệ" };
  }
  const vat = calcInvoiceVat(d.amount, d.vatRate);
  await prisma.purchaseInvoice.update({
    where: { id: invoice.id },
    data: {
      invoiceNo: d.invoiceNo,
      amount: d.amount,
      vatRate: vat.vatRate,
      vatAmount: vat.vatAmount,
      dueDate,
      notes: d.notes || null,
      status: "UNPAID",
    },
  });
  await writeAudit({
    actor: user,
    action: "SUPPLIER_INVOICE_UPDATED",
    entityType: "PURCHASE_INVOICE",
    entityId: invoice.id,
    projectId: invoice.projectId,
    summary: `${user.name} sửa hóa đơn NCC ${d.invoiceNo} (${Math.round(d.amount).toLocaleString("vi-VN")} đ)`,
    metadata: { before: { invoiceNo: invoice.invoiceNo, amount: invoice.amount }, after: { invoiceNo: d.invoiceNo, amount: d.amount } },
  });
  revalidateProcurement(invoice.projectId);
  return { ok: true as const };
}

export async function deleteSupplierInvoiceAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "ACCOUNTING"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { ok: false as const, error: "Thiếu hóa đơn cần xoá" };
  const invoice = await prisma.purchaseInvoice.findUnique({ where: { id } });
  if (!invoice) return { ok: false as const, error: "Không tìm thấy hóa đơn NCC" };
  const payments = await prisma.supplierPayment.count({ where: { invoiceId: id } });
  if (invoice.paidAmount > 0.009 || payments > 0) {
    return { ok: false as const, error: "Hóa đơn đã có thanh toán nên không thể xoá." };
  }
  await prisma.purchaseInvoice.delete({ where: { id } });
  await writeAudit({
    actor: user,
    action: "SUPPLIER_INVOICE_DELETED",
    entityType: "PURCHASE_INVOICE",
    entityId: id,
    projectId: invoice.projectId,
    summary: `${user.name} xoá hóa đơn NCC ${invoice.invoiceNo} (${Math.round(invoice.amount).toLocaleString("vi-VN")} đ)`,
    metadata: { invoiceNo: invoice.invoiceNo, amount: invoice.amount },
  });
  revalidateProcurement(invoice.projectId);
  return { ok: true as const };
}

export async function deletePurchaseOrderAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "WAREHOUSE"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { ok: false as const, error: "Thiếu đơn mua hàng cần xoá" };
  const po = await prisma.purchaseOrder.findUnique({
    where: { id },
    include: { lines: true, invoices: true },
  });
  if (!po) return { ok: false as const, error: "Không tìm thấy đơn mua hàng" };
  const received = po.lines.some((l) => l.receivedBaseQty > 0.0001);
  if (received || po.invoices.length > 0 || ["PARTIAL_RECEIVED", "RECEIVED", "CLOSED"].includes(po.status)) {
    return { ok: false as const, error: "PO đã nhập kho hoặc đã có hóa đơn nên không thể xoá." };
  }
  await prisma.$transaction(async (tx) => {
    if (po.materialRequestId) {
      await tx.materialRequest.update({
        where: { id: po.materialRequestId },
        data: { status: "PENDING_APPROVAL" },
      });
    }
    await tx.purchaseOrder.delete({ where: { id } });
    await writeAudit(
      {
        actor: user,
        action: "PURCHASE_ORDER_DELETED",
        entityType: "PURCHASE_ORDER",
        entityId: id,
        projectId: po.projectId,
        summary: `${user.name} xoá PO ${po.poNo} (${Math.round(po.totalAmount).toLocaleString("vi-VN")} đ)`,
        metadata: { poNo: po.poNo, totalAmount: po.totalAmount },
      },
      tx
    );
  });
  revalidateProcurement(po.projectId ?? undefined);
  return { ok: true as const };
}

export async function deleteMaterialRequestAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "WAREHOUSE", "DESIGN", "PM_SITE"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { ok: false as const, error: "Thiếu yêu cầu vật tư cần xoá" };
  const mr = await prisma.materialRequest.findUnique({
    where: { id },
    include: { purchaseOrders: true },
  });
  if (!mr) return { ok: false as const, error: "Không tìm thấy yêu cầu vật tư" };
  if (mr.projectId && !(await canAccessProject(user, mr.projectId))) {
    return { ok: false as const, error: "Bạn chưa được phân công vào dự án này." };
  }
  if (mr.purchaseOrders.length > 0) {
    return { ok: false as const, error: "MR đã được gắn với đơn mua hàng PO nên không thể xoá." };
  }
  await prisma.materialRequest.delete({ where: { id } });
  await writeAudit({
    actor: user,
    action: "MATERIAL_REQUEST_DELETED",
    entityType: "MATERIAL_REQUEST",
    entityId: id,
    projectId: mr.projectId,
    summary: `${user.name} xoá yêu cầu vật tư ${mr.mrNo}`,
    metadata: { mrNo: mr.mrNo, requestType: mr.requestType },
  });
  revalidateProcurement(mr.projectId);
  return { ok: true as const };
}
