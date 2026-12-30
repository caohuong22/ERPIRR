"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ACCESS_DENIED_MESSAGE, requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { computeProjectBoqAllowance } from "@/lib/boq";
import { prisma } from "@/lib/db";
import { nextDocNo } from "@/lib/doc-number";
import { canAccessProject } from "@/lib/project-access";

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

  const itemIds = Array.from(new Set(lines.map((l) => l.itemId)));
  const items = await prisma.item.findMany({ where: { id: { in: itemIds } } });
  const itemById = new Map(items.map((i) => [i.id, i]));
  for (const line of lines) {
    if (!itemById.has(line.itemId)) return { ok: false as const, error: "Không tìm thấy vật tư trong danh mục" };
  }

  const allowance = await computeProjectBoqAllowance(prisma, d.projectId);
  const boqRemainingByItem = new Map(allowance.rows.map((r) => [r.itemId, Math.max(0, r.remainingBaseQty)]));
  const overBoq = allowance.hasBoq && lines.some((l) => l.qty > (boqRemainingByItem.get(l.itemId) ?? 0) + 0.0001);

  let mrNo = "";
  await prisma.$transaction(async (tx) => {
    mrNo = await nextDocNo(tx, "MR");
    const mr = await tx.materialRequest.create({
      data: {
        mrNo,
        projectId: d.projectId,
        requestedBy: user.name,
        neededDate: d.neededDate ? new Date(d.neededDate) : null,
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
  if (d.materialRequestId) {
    const mr = await prisma.materialRequest.findUnique({ where: { id: d.materialRequestId } });
    if (!mr) return { ok: false as const, error: "Không tìm thấy yêu cầu vật tư" };
  }

  const totalAmount = lines.reduce((sum, l) => sum + l.qty * l.unitPrice, 0);
  let poNo = "";
  await prisma.$transaction(async (tx) => {
    poNo = await nextDocNo(tx, "PO");
    const po = await tx.purchaseOrder.create({
      data: {
        poNo,
        supplierId: d.supplierId,
        projectId: d.projectId || null,
        materialRequestId: d.materialRequestId || null,
        status: "SENT",
        expectedDeliveryDate: d.expectedDeliveryDate ? new Date(d.expectedDeliveryDate) : null,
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
        projectId: d.projectId || null,
        summary: `${user.name} tạo đơn mua hàng ${poNo} — ${supplier.name}, ${lines.length} dòng, ${Math.round(totalAmount).toLocaleString("vi-VN")} đ`,
        metadata: { poNo, supplier: supplier.name, totalAmount, lines: lines.length },
      },
      tx
    );
  });

  revalidateProcurement(d.projectId ?? null);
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
      fullyReceived = updatedLines.every((l) => l.qty - l.receivedBaseQty <= 0.0001);
      await tx.purchaseOrder.update({
        where: { id: po.id },
        data: { status: fullyReceived ? "RECEIVED" : "PARTIAL_RECEIVED" },
      });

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
  if (d.poId) {
    const po = await prisma.purchaseOrder.findUnique({ where: { id: d.poId } });
    if (!po || po.supplierId !== d.supplierId) {
      return { ok: false as const, error: "Đơn mua hàng không thuộc nhà cung cấp đã chọn" };
    }
  }
  try {
    const invoice = await prisma.purchaseInvoice.create({
      data: {
        invoiceNo: d.invoiceNo,
        supplierId: d.supplierId,
        poId: d.poId || null,
        projectId: d.projectId || null,
        amount: d.amount,
        dueDate: d.dueDate ? new Date(d.dueDate) : null,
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
      projectId: d.projectId || null,
      summary: `${user.name} ghi nhận công nợ NCC ${supplier.name} — HĐ ${invoice.invoiceNo}: ${Math.round(d.amount).toLocaleString("vi-VN")} đ`,
      metadata: { invoiceNo: d.invoiceNo, supplier: supplier.name, amount: d.amount, poId: d.poId ?? null },
    });
    revalidateProcurement(d.projectId ?? null);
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
    include: { supplier: true },
  });
  if (!invoice) return { ok: false as const, error: "Không tìm thấy hóa đơn NCC" };
  const outstanding = Math.round((invoice.amount - invoice.paidAmount) * 100) / 100;
  if (outstanding <= 0.009) return { ok: false as const, error: "Hóa đơn đã thanh toán đủ" };
  if (d.amount > outstanding + 0.01) {
    return {
      ok: false as const,
      error: `Số tiền thanh toán vượt công nợ còn lại (${Math.round(outstanding).toLocaleString("vi-VN")} đ)`,
    };
  }

  let paymentNo = "";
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
      await writeAudit(
        {
          actor: user,
          action: "SUPPLIER_INVOICE_PAID",
          entityType: "PURCHASE_INVOICE",
          entityId: invoice.id,
          projectId: invoice.projectId,
          summary: `${user.name} thanh toán NCC ${invoice.supplier.name} ${Math.round(d.amount).toLocaleString("vi-VN")} đ cho HĐ ${invoice.invoiceNo} (phiếu ${paymentNo})`,
          metadata: { invoiceNo: invoice.invoiceNo, amount: d.amount, paymentNo, status },
        },
        tx
      );
      newStatus = status;
    });
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Không thanh toán được hóa đơn NCC" };
  }

  revalidateProcurement(invoice.projectId);
  return {
    ok: true as const,
    message: `Đã thanh toán ${Math.round(d.amount).toLocaleString("vi-VN")} đ cho HĐ ${invoice.invoiceNo} (phiếu ${paymentNo}) — ${newStatus === "PAID" ? "đã tất toán" : "còn nợ"}`,
  };
}
