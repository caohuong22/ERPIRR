"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ACCESS_DENIED_MESSAGE, requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { nextDocNo } from "@/lib/doc-number";
import { canAccessProject } from "@/lib/project-access";

function revalidateInventory() {
  revalidatePath("/warehouse");
  revalidatePath("/procurement");
}

export async function createReservationAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "WAREHOUSE", "PM_SITE"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const parsed = z
    .object({
      itemId: z.string().min(1, "Chọn vật tư"),
      warehouseId: z.string().min(1, "Chọn kho"),
      projectId: z.string().optional(),
      qty: z.coerce.number().positive("Số lượng giữ chỗ phải > 0"),
      note: z.string().trim().max(300).optional(),
    })
    .safeParse({
      itemId: formData.get("itemId"),
      warehouseId: formData.get("warehouseId"),
      projectId: formData.get("projectId") || undefined,
      qty: formData.get("qty"),
      note: formData.get("note") || undefined,
    });
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Dữ liệu giữ chỗ không hợp lệ" };
  }
  const d = parsed.data;
  if (d.projectId && !(await canAccessProject(user, d.projectId))) {
    return { ok: false as const, error: "Bạn chưa được phân công vào dự án này." };
  }
  const [item, warehouse] = await Promise.all([
    prisma.item.findUnique({ where: { id: d.itemId } }),
    prisma.warehouse.findUnique({ where: { id: d.warehouseId } }),
  ]);
  if (!item) return { ok: false as const, error: "Không tìm thấy vật tư" };
  if (!warehouse) return { ok: false as const, error: "Không tìm thấy kho" };

  try {
    const reservation = await prisma.$transaction(async (tx) => {
      const balances = await tx.stockBalance.findMany({
        where: { warehouseId: d.warehouseId, itemId: d.itemId },
      });
      const onHand = balances.reduce((s, b) => s + b.onHandBaseQty, 0);
      const reserved = balances.reduce((s, b) => s + b.reservedBaseQty, 0);
      const available = Math.max(0, onHand - reserved);
      if (d.qty > available + 0.0001) {
        throw new Error(
          `Tồn khả dụng không đủ để giữ chỗ (khả dụng ${Math.round(available * 100) / 100} ${item.baseUom}, yêu cầu ${d.qty}).`
        );
      }
      const reservationNo = await nextDocNo(tx, "RSV", { padStart: 4 });
      const created = await tx.stockReservation.create({
        data: {
          reservationNo,
          itemId: d.itemId,
          warehouseId: d.warehouseId,
          projectId: d.projectId || null,
          qty: d.qty,
          note: d.note || null,
          status: "ACTIVE",
          createdBy: user.name,
        },
      });
      const target =
        balances.find((b) => b.projectId === null) ?? balances[0];
      if (target) {
        await tx.stockBalance.update({
          where: { id: target.id },
          data: { reservedBaseQty: { increment: d.qty } },
        });
      }
      await writeAudit(
        {
          actor: user,
          action: "STOCK_RESERVED",
          entityType: "STOCK_RESERVATION",
          entityId: created.id,
          projectId: d.projectId || null,
          summary: `${user.name} giữ chỗ ${d.qty} ${item.baseUom} ${item.sku} tại kho ${warehouse.code}${d.projectId ? " cho dự án" : ""}`,
          metadata: { reservationNo, itemSku: item.sku, qty: d.qty, warehouseCode: warehouse.code },
        },
        tx
      );
      return created;
    });
    revalidateInventory();
    return { ok: true as const, message: `Đã giữ chỗ ${reservation.reservationNo}` };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Không giữ chỗ được" };
  }
}

export async function releaseReservationAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "WAREHOUSE", "PM_SITE"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { ok: false as const, error: "Thiếu phiếu giữ chỗ" };
  const reservation = await prisma.stockReservation.findUnique({ where: { id } });
  if (!reservation) return { ok: false as const, error: "Không tìm thấy phiếu giữ chỗ" };
  if (reservation.projectId) {
    if (!(await canAccessProject(user, reservation.projectId))) {
      return { ok: false as const, error: "Bạn chưa được phân công vào dự án này." };
    }
  } else if (user.role === "PM_SITE") {
    return { ok: false as const, error: "Chỉ Giám đốc hoặc Thủ kho mới được giải phóng giữ chỗ kho chung." };
  }
  if (reservation.status !== "ACTIVE") {
    return { ok: false as const, error: "Phiếu giữ chỗ không còn hiệu lực" };
  }
  try {
    await prisma.$transaction(async (tx) => {
      const updated = await tx.stockReservation.updateMany({
        where: { id: reservation.id, status: "ACTIVE" },
        data: { status: "RELEASED" },
      });
      if (updated.count !== 1) throw new Error("Phiếu giữ chỗ vừa được xử lý bởi giao dịch khác");
      const balances = await tx.stockBalance.findMany({
        where: { warehouseId: reservation.warehouseId, itemId: reservation.itemId },
      });
      let remainingToRelease = reservation.qty;
      const ordered = [...balances].sort((a, b) => (a.projectId === null ? -1 : b.projectId === null ? 1 : 0));
      for (const bal of ordered) {
        if (remainingToRelease <= 0.0001) break;
        const releaseHere = Math.min(bal.reservedBaseQty, remainingToRelease);
        if (releaseHere <= 0) continue;
        await tx.stockBalance.update({
          where: { id: bal.id },
          data: { reservedBaseQty: { decrement: releaseHere } },
        });
        remainingToRelease -= releaseHere;
      }
      await writeAudit(
        {
          actor: user,
          action: "STOCK_RESERVATION_RELEASED",
          entityType: "STOCK_RESERVATION",
          entityId: reservation.id,
          projectId: reservation.projectId,
          summary: `${user.name} giải phóng giữ chỗ ${reservation.reservationNo} (${reservation.qty})`,
          metadata: { reservationNo: reservation.reservationNo, qty: reservation.qty },
        },
        tx
      );
    });
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Không giải phóng được giữ chỗ" };
  }
  revalidateInventory();
  return { ok: true as const, message: `Đã giải phóng giữ chỗ ${reservation.reservationNo}` };
}
