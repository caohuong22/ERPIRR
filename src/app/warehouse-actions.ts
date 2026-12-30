"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ACCESS_DENIED_MESSAGE, requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { nextDocNo } from "@/lib/doc-number";

function revalidateWarehouse() {
  revalidatePath("/warehouse");
  revalidatePath("/");
  revalidatePath("/projects");
}

const itemUpdateSchema = z.object({
  id: z.string().trim().min(1, "Thiếu vật tư cần sửa"),
  name: z.string().trim().min(2, "Nhập tên vật tư"),
  category: z.string().trim().min(1, "Chọn danh mục"),
  brand: z.string().trim().optional(),
  baseUom: z.string().trim().min(1, "Nhập đơn vị gốc"),
  standardCost: z.coerce.number().min(0, "Giá vốn không được âm"),
  listPrice: z.coerce.number().min(0, "Giá bán không được âm"),
  minStock: z.coerce.number().min(0, "Tồn tối thiểu không được âm").default(0),
  maxStock: z.coerce.number().min(0, "Tồn tối đa không được âm").default(0),
  packUomName: z.string().trim().optional(),
  packFactorToBase: z.coerce.number().optional(),
});

export async function updateCatalogItemAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "WAREHOUSE", "DESIGN"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };

  const parsed = itemUpdateSchema.safeParse({
    id: formData.get("id"),
    name: formData.get("name"),
    category: formData.get("category"),
    brand: formData.get("brand") || undefined,
    baseUom: formData.get("baseUom"),
    standardCost: formData.get("standardCost"),
    listPrice: formData.get("listPrice"),
    minStock: formData.get("minStock") ?? 0,
    maxStock: formData.get("maxStock") ?? 0,
    packUomName: formData.get("packUomName") || undefined,
    packFactorToBase: formData.get("packFactorToBase") || undefined,
  });
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Dữ liệu vật tư không hợp lệ" };
  }
  const d = parsed.data;
  if (d.maxStock > 0 && d.minStock > d.maxStock) {
    return { ok: false as const, error: "Tồn tối thiểu không được lớn hơn tồn tối đa" };
  }
  if ((d.packUomName && (!d.packFactorToBase || d.packFactorToBase <= 1)) || (!d.packUomName && d.packFactorToBase && d.packFactorToBase > 0)) {
    return {
      ok: false as const,
      error: "Đơn vị quy đổi cần có cả tên đơn vị và hệ số quy đổi lớn hơn 1",
    };
  }
  const existing = await prisma.item.findUnique({ where: { id: d.id } });
  if (!existing) return { ok: false as const, error: "Không tìm thấy vật tư" };
  if (d.baseUom !== existing.baseUom) {
    const [balances, movementLines, boqLines] = await Promise.all([
      prisma.stockBalance.count({ where: { itemId: existing.id } }),
      prisma.stockMovementLine.count({ where: { itemId: existing.id } }),
      prisma.boqLine.count({ where: { itemId: existing.id } }),
    ]);
    if (balances + movementLines + boqLines > 0) {
      return {
        ok: false as const,
        error: "Không thể đổi đơn vị gốc khi vật tư đã có tồn kho / phiếu kho / BOQ — số lượng sẽ bị sai nghĩa.",
      };
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.item.update({
      where: { id: existing.id },
      data: {
        name: d.name,
        category: d.category,
        brand: d.brand || null,
        baseUom: d.baseUom,
        standardCost: d.standardCost,
        listPrice: d.listPrice,
        minStock: d.minStock,
        maxStock: d.maxStock,
      },
    });
    if (d.packUomName && d.packFactorToBase && d.packFactorToBase > 1) {
      const conv = await tx.itemUomConversion.findFirst({ where: { itemId: existing.id } });
      if (conv) {
        await tx.itemUomConversion.update({
          where: { id: conv.id },
          data: { uomName: d.packUomName, factorToBase: d.packFactorToBase },
        });
      } else {
        await tx.itemUomConversion.create({
          data: {
            itemId: existing.id,
            uomName: d.packUomName,
            factorToBase: d.packFactorToBase,
            isDefaultPurchase: true,
          },
        });
      }
    }
  });

  await writeAudit({
    actor: user,
    action: "ITEM_UPDATED",
    entityType: "ITEM",
    entityId: existing.id,
    summary: `${user.name} cập nhật vật tư ${existing.sku} — ${d.name}`,
    metadata: {
      sku: existing.sku,
      before: { name: existing.name, standardCost: existing.standardCost, listPrice: existing.listPrice },
      after: { name: d.name, standardCost: d.standardCost, listPrice: d.listPrice },
    },
  });

  revalidateWarehouse();
  return { ok: true as const };
}

export async function deleteCatalogItemAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "WAREHOUSE"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };

  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { ok: false as const, error: "Thiếu vật tư cần xoá" };
  const item = await prisma.item.findUnique({ where: { id } });
  if (!item) return { ok: false as const, error: "Không tìm thấy vật tư" };

  const [boqLines, stockLines, stockBalances, mrLines, poLines, kitAsParent, kitAsChild, subAsBase, subAsSub] =
    await Promise.all([
      prisma.boqLine.count({ where: { itemId: id } }),
      prisma.stockMovementLine.count({ where: { itemId: id } }),
      prisma.stockBalance.count({ where: { itemId: id } }),
      prisma.materialRequestLine.count({ where: { itemId: id } }),
      prisma.purchaseOrderLine.count({ where: { itemId: id } }),
      prisma.itemKitComponent.count({ where: { kitItemId: id } }),
      prisma.itemKitComponent.count({ where: { componentItemId: id } }),
      prisma.itemSubstitute.count({ where: { itemId: id } }),
      prisma.itemSubstitute.count({ where: { substituteItemId: id } }),
    ]);

  if (boqLines + stockLines + stockBalances + mrLines + poLines + kitAsChild + subAsBase + subAsSub > 0) {
    return {
      ok: false as const,
      error:
        "Vật tư đã phát sinh dữ liệu (BOQ / kho / mua hàng / Kit BOM) nên không thể xoá — chỉ có thể sửa thông tin.",
    };
  }

  await prisma.$transaction(async (tx) => {
    await tx.itemKitComponent.deleteMany({ where: { kitItemId: id } });
    await tx.itemUomConversion.deleteMany({ where: { itemId: id } });
    await tx.item.delete({ where: { id } });
  });

  await writeAudit({
    actor: user,
    action: "ITEM_DELETED",
    entityType: "ITEM",
    entityId: id,
    summary: `${user.name} xoá vật tư ${item.sku} — ${item.name}`,
    metadata: { sku: item.sku, name: item.name },
  });

  revalidateWarehouse();
  return { ok: true as const };
}

const warehouseCreateSchema = z.object({
  code: z.string().trim().min(2, "Nhập mã kho (VD: KHO-PRJ02)").max(40),
  name: z.string().trim().min(2, "Nhập tên kho").max(120),
  warehouseType: z.enum(["MAIN", "SITE"]),
  projectId: z.string().optional(),
});

export async function createWarehouseAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "WAREHOUSE"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };

  const parsed = warehouseCreateSchema.safeParse({
    code: formData.get("code") ? String(formData.get("code")).trim().toUpperCase() : "",
    name: formData.get("name"),
    warehouseType: formData.get("warehouseType"),
    projectId: formData.get("projectId") || undefined,
  });
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Dữ liệu kho không hợp lệ" };
  }
  const d = parsed.data;
  if (d.warehouseType === "SITE" && !d.projectId) {
    return { ok: false as const, error: "Kho công trình phải gắn với dự án" };
  }
  if (d.projectId) {
    const project = await prisma.project.findUnique({ where: { id: d.projectId } });
    if (!project) return { ok: false as const, error: "Dự án không tồn tại" };
  }
  const duplicate = await prisma.warehouse.findUnique({ where: { code: d.code } });
  if (duplicate) return { ok: false as const, error: `Mã kho ${d.code} đã tồn tại` };

  const created = await prisma.warehouse.create({
    data: {
      code: d.code,
      name: d.name,
      warehouseType: d.warehouseType,
      projectId: d.warehouseType === "SITE" ? (d.projectId ?? null) : null,
    },
  });

  await writeAudit({
    actor: user,
    action: "WAREHOUSE_CREATED",
    entityType: "WAREHOUSE",
    entityId: created.id,
    summary: `${user.name} tạo kho ${created.code} — ${created.name} (${created.warehouseType})`,
    metadata: { code: created.code, warehouseType: created.warehouseType, projectId: created.projectId },
  });

  revalidateWarehouse();
  return { ok: true as const };
}

const warehouseUpdateSchema = z.object({
  id: z.string().trim().min(1, "Thiếu kho cần sửa"),
  name: z.string().trim().min(2, "Nhập tên kho").max(120),
  warehouseType: z.enum(["MAIN", "SITE"]),
  projectId: z.string().optional(),
});

export async function updateWarehouseAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "WAREHOUSE"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };

  const parsed = warehouseUpdateSchema.safeParse({
    id: formData.get("id"),
    name: formData.get("name"),
    warehouseType: formData.get("warehouseType"),
    projectId: formData.get("projectId") || undefined,
  });
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Dữ liệu kho không hợp lệ" };
  }
  const d = parsed.data;
  const existing = await prisma.warehouse.findUnique({ where: { id: d.id } });
  if (!existing) return { ok: false as const, error: "Không tìm thấy kho" };
  if (d.warehouseType === "SITE" && !d.projectId) {
    return { ok: false as const, error: "Kho công trình phải gắn với dự án" };
  }
  if (d.warehouseType === "MAIN" && existing.warehouseType === "SITE") {
    return { ok: false as const, error: "Không thể chuyển kho công trình thành kho tổng — hãy tạo kho tổng mới." };
  }
  if (d.projectId && d.warehouseType === "SITE") {
    const project = await prisma.project.findUnique({ where: { id: d.projectId } });
    if (!project) return { ok: false as const, error: "Dự án không tồn tại" };
  }

  await prisma.warehouse.update({
    where: { id: existing.id },
    data: {
      name: d.name,
      warehouseType: d.warehouseType,
      projectId: d.warehouseType === "SITE" ? (d.projectId ?? null) : null,
    },
  });

  await writeAudit({
    actor: user,
    action: "WAREHOUSE_UPDATED",
    entityType: "WAREHOUSE",
    entityId: existing.id,
    summary: `${user.name} cập nhật kho ${existing.code} — ${d.name}`,
    metadata: { code: existing.code, before: { name: existing.name, warehouseType: existing.warehouseType }, after: { name: d.name, warehouseType: d.warehouseType } },
  });

  revalidateWarehouse();
  return { ok: true as const };
}

export async function deleteWarehouseAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "WAREHOUSE"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };

  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { ok: false as const, error: "Thiếu kho cần xoá" };
  const existing = await prisma.warehouse.findUnique({ where: { id } });
  if (!existing) return { ok: false as const, error: "Không tìm thấy kho" };

  const [balances, movesOut, movesIn] = await Promise.all([
    prisma.stockBalance.count({ where: { warehouseId: id } }),
    prisma.stockMovement.count({ where: { fromWarehouseId: id } }),
    prisma.stockMovement.count({ where: { toWarehouseId: id } }),
  ]);
  if (balances + movesOut + movesIn > 0) {
    return {
      ok: false as const,
      error: "Kho đã phát sinh tồn kho hoặc phiếu nhập/xuất nên không thể xoá.",
    };
  }
  if (existing.warehouseType === "MAIN") {
    const otherMain = await prisma.warehouse.count({
      where: { warehouseType: "MAIN", id: { not: id } },
    });
    if (otherMain === 0) {
      return { ok: false as const, error: "Phải còn ít nhất 1 kho tổng (MAIN) trong hệ thống." };
    }
  }

  await prisma.warehouse.delete({ where: { id } });
  await writeAudit({
    actor: user,
    action: "WAREHOUSE_DELETED",
    entityType: "WAREHOUSE",
    entityId: id,
    summary: `${user.name} xoá kho ${existing.code} — ${existing.name}`,
    metadata: { code: existing.code, name: existing.name },
  });

  revalidateWarehouse();
  return { ok: true as const };
}

const adjustSchema = z.object({
  warehouseId: z.string().min(1, "Chọn kho"),
  itemId: z.string().min(1, "Chọn vật tư"),
  newQty: z.coerce.number().min(0, "Tồn kho thực tế không được âm"),
  notes: z.string().trim().optional(),
});

const round3 = (n: number) => Math.round(n * 1000) / 1000;

export async function adjustStockAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "WAREHOUSE"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };

  const parsed = adjustSchema.safeParse({
    warehouseId: formData.get("warehouseId"),
    itemId: formData.get("itemId"),
    newQty: formData.get("newQty"),
    notes: formData.get("notes") || undefined,
  });
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Dữ liệu kiểm kê không hợp lệ" };
  }
  const d = parsed.data;
  const [warehouse, item] = await Promise.all([
    prisma.warehouse.findUnique({ where: { id: d.warehouseId } }),
    prisma.item.findUnique({ where: { id: d.itemId } }),
  ]);
  if (!warehouse) return { ok: false as const, error: "Không tìm thấy kho" };
  if (!item) return { ok: false as const, error: "Không tìm thấy vật tư" };

  const newQty = round3(d.newQty);
  let docNo = "";
  try {
    docNo = await prisma.$transaction(async (tx) => {
      const balance = await tx.stockBalance.findFirst({
        where: { warehouseId: d.warehouseId, itemId: d.itemId, projectId: null },
      });
      const currentQty = round3(balance?.onHandBaseQty ?? 0);
      const reservedQty = round3(balance?.reservedBaseQty ?? 0);
      const delta = round3(newQty - currentQty);
      if (delta === 0) {
        throw new Error("Tồn kho thực tế không thay đổi so với hệ thống.");
      }
      if (!balance && newQty === 0) {
        throw new Error("Vật tư chưa có tồn trong kho này.");
      }
      if (newQty + 0.0001 < reservedQty) {
        throw new Error(
          `Không thể điều chỉnh tồn thấp hơn lượng đang giữ chỗ (${reservedQty} ${item.baseUom}).`
        );
      }

      const absDelta = Math.abs(delta);
      if (balance) {
        const updated = await tx.stockBalance.updateMany({
          where: { id: balance.id, onHandBaseQty: balance.onHandBaseQty },
          data: { onHandBaseQty: newQty },
        });
        if (updated.count !== 1) {
          throw new Error("Tồn kho vừa thay đổi bởi giao dịch khác, vui lòng kiểm kê lại.");
        }
      } else {
        await tx.stockBalance.create({
          data: { warehouseId: d.warehouseId, itemId: d.itemId, onHandBaseQty: newQty },
        });
      }

      const no = await nextDocNo(tx, "KK");
      await tx.stockMovement.create({
        data: {
          docNo: no,
          movementType: "ADJUST",
          fromWarehouseId: delta < 0 ? d.warehouseId : null,
          toWarehouseId: delta > 0 ? d.warehouseId : null,
          status: "POSTED",
          createdBy: user.name,
          notes: d.notes || `Kiểm kê/điều chỉnh tồn: ${currentQty} → ${newQty} ${item.baseUom}`,
          lines: {
            create: [
              {
                itemId: item.id,
                inputQty: absDelta,
                inputUom: item.baseUom,
                baseQty: absDelta,
                unitCostAtPosting: item.standardCost,
                totalCost: absDelta * item.standardCost,
              },
            ],
          },
        },
      });
      await writeAudit(
        {
          actor: user,
          action: "STOCK_ADJUSTED",
          entityType: "STOCK_MOVEMENT",
          entityId: no,
          summary: `${user.name} kiểm kê kho ${warehouse.code}: ${item.sku} ${currentQty} → ${newQty} ${item.baseUom} (${delta > 0 ? "+" : ""}${delta})`,
          metadata: { docNo: no, warehouseId: d.warehouseId, itemId: item.id, currentQty, newQty, delta },
        },
        tx
      );
      return no;
    });
  } catch (error) {
    return {
      ok: false as const,
      error: error instanceof Error ? error.message : "Không điều chỉnh được tồn kho",
    };
  }

  revalidateWarehouse();
  return { ok: true as const, message: `Đã điều chỉnh tồn ${item.sku} (phiếu ${docNo}).` };
}
