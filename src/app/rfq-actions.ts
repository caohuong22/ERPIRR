"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ACCESS_DENIED_MESSAGE, requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { nextDocNo } from "@/lib/doc-number";
import { notifyRoles } from "@/lib/notifications";
import { canAccessProject } from "@/lib/project-access";

function revalidateRfq() {
  revalidatePath("/rfq");
  revalidatePath("/procurement");
}

const rfqRoles = ["DIRECTOR", "PM_SITE", "WAREHOUSE", "ACCOUNTING"] as const;

export async function createRfqAction(formData: FormData) {
  const user = await requireRole(rfqRoles);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const parsed = z
    .object({
      projectId: z.string().min(1, "Chọn dự án"),
      title: z.string().trim().min(3, "Nhập tiêu đề RFQ"),
      deadline: z.string().optional(),
      notes: z.string().trim().max(500).optional(),
      itemId: z.string().min(1, "Chọn vật tư"),
      qty: z.coerce.number().positive("Số lượng phải > 0"),
      lineNote: z.string().trim().max(200).optional(),
    })
    .safeParse({
      projectId: formData.get("projectId"),
      title: formData.get("title"),
      deadline: formData.get("deadline") || undefined,
      notes: formData.get("notes") || undefined,
      itemId: formData.get("itemId"),
      qty: formData.get("qty"),
      lineNote: formData.get("lineNote") || undefined,
    });
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Dữ liệu RFQ không hợp lệ" };
  }
  const d = parsed.data;
  if (!(await canAccessProject(user, d.projectId))) {
    return { ok: false as const, error: "Bạn chưa được phân công vào dự án này." };
  }
  const item = await prisma.item.findUnique({ where: { id: d.itemId } });
  if (!item) return { ok: false as const, error: "Không tìm thấy vật tư" };
  let deadline: Date | null = null;
  if (d.deadline) {
    deadline = new Date(d.deadline);
    if (Number.isNaN(deadline.getTime())) return { ok: false as const, error: "Hạn báo giá không hợp lệ" };
  }
  try {
    const rfq = await prisma.$transaction(async (tx) => {
      const rfqNo = await nextDocNo(tx, "RFQ", { padStart: 4 });
      const created = await tx.rfq.create({
        data: {
          rfqNo,
          projectId: d.projectId,
          title: d.title,
          deadline,
          notes: d.notes || null,
          createdBy: user.name,
          lines: {
            create: {
              itemId: d.itemId,
              qty: d.qty,
              uom: item.baseUom,
              note: d.lineNote || null,
            },
          },
        },
      });
      await writeAudit(
        {
          actor: user,
          action: "RFQ_CREATED",
          entityType: "RFQ",
          entityId: created.id,
          projectId: d.projectId,
          summary: `${user.name} tạo RFQ ${rfqNo} — ${d.title}`,
          metadata: { rfqNo, itemSku: item.sku, qty: d.qty },
        },
        tx
      );
      return created;
    });
    revalidateRfq();
    return { ok: true as const, message: `Đã tạo RFQ ${rfq.rfqNo}` };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Không tạo được RFQ" };
  }
}

export async function addRfqLineAction(formData: FormData) {
  const user = await requireRole(rfqRoles);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const parsed = z
    .object({
      rfqId: z.string().min(1),
      itemId: z.string().min(1, "Chọn vật tư"),
      qty: z.coerce.number().positive("Số lượng phải > 0"),
      note: z.string().trim().max(200).optional(),
    })
    .safeParse({
      rfqId: formData.get("rfqId"),
      itemId: formData.get("itemId"),
      qty: formData.get("qty"),
      note: formData.get("note") || undefined,
    });
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Dữ liệu dòng RFQ không hợp lệ" };
  }
  const d = parsed.data;
  const rfq = await prisma.rfq.findUnique({ where: { id: d.rfqId } });
  if (!rfq) return { ok: false as const, error: "Không tìm thấy RFQ" };
  if (rfq.status !== "OPEN") return { ok: false as const, error: "RFQ không còn mở để thêm dòng" };
  if (!(await canAccessProject(user, rfq.projectId))) {
    return { ok: false as const, error: "Bạn chưa được phân công vào dự án này." };
  }
  const item = await prisma.item.findUnique({ where: { id: d.itemId } });
  if (!item) return { ok: false as const, error: "Không tìm thấy vật tư" };
  await prisma.rfqLine.create({
    data: { rfqId: rfq.id, itemId: d.itemId, qty: d.qty, uom: item.baseUom, note: d.note || null },
  });
  revalidateRfq();
  return { ok: true as const };
}

export async function deleteRfqLineAction(formData: FormData) {
  const user = await requireRole(rfqRoles);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { ok: false as const, error: "Thiếu dòng RFQ" };
  const line = await prisma.rfqLine.findUnique({ where: { id }, include: { rfq: true } });
  if (!line) return { ok: false as const, error: "Không tìm thấy dòng RFQ" };
  if (!(await canAccessProject(user, line.rfq.projectId))) {
    return { ok: false as const, error: "Bạn chưa được phân công vào dự án này." };
  }
  if (line.rfq.status !== "OPEN") return { ok: false as const, error: "RFQ không còn mở để xoá dòng" };
  await prisma.rfqLine.delete({ where: { id } });
  revalidateRfq();
  return { ok: true as const };
}

export async function addRfqQuoteAction(formData: FormData) {
  const user = await requireRole(rfqRoles);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const parsed = z
    .object({
      rfqId: z.string().min(1),
      supplierId: z.string().min(1, "Chọn nhà cung cấp"),
      totalAmount: z.coerce.number().positive("Tổng báo giá phải > 0"),
      leadTimeDays: z.coerce.number().int().min(0).max(365).default(7),
      notes: z.string().trim().max(500).optional(),
    })
    .safeParse({
      rfqId: formData.get("rfqId"),
      supplierId: formData.get("supplierId"),
      totalAmount: formData.get("totalAmount"),
      leadTimeDays: formData.get("leadTimeDays") ?? 7,
      notes: formData.get("notes") || undefined,
    });
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Dữ liệu báo giá NCC không hợp lệ" };
  }
  const d = parsed.data;
  const rfq = await prisma.rfq.findUnique({ where: { id: d.rfqId } });
  if (!rfq) return { ok: false as const, error: "Không tìm thấy RFQ" };
  if (rfq.status !== "OPEN" && rfq.status !== "CLOSED") {
    return { ok: false as const, error: "RFQ đã chốt/duyệt — không thể thêm báo giá" };
  }
  if (!(await canAccessProject(user, rfq.projectId))) {
    return { ok: false as const, error: "Bạn chưa được phân công vào dự án này." };
  }
  const supplier = await prisma.supplier.findUnique({ where: { id: d.supplierId } });
  if (!supplier) return { ok: false as const, error: "Không tìm thấy nhà cung cấp" };
  try {
    await prisma.$transaction(async (tx) => {
      const freshRfq = await tx.rfq.findUnique({ where: { id: rfq.id }, select: { status: true } });
      if (!freshRfq || (freshRfq.status !== "OPEN" && freshRfq.status !== "CLOSED")) {
        throw new Error("RFQ đã chốt/duyệt — không thể thêm báo giá");
      }
      const existing = await tx.rfqQuote.findFirst({
        where: { rfqId: rfq.id, supplierId: d.supplierId },
      });
      if (existing) {
        await tx.rfqQuote.update({
          where: { id: existing.id },
          data: { totalAmount: d.totalAmount, leadTimeDays: d.leadTimeDays, notes: d.notes || null },
        });
      } else {
        await tx.rfqQuote.create({
          data: {
            rfqId: rfq.id,
            supplierId: d.supplierId,
            totalAmount: d.totalAmount,
            leadTimeDays: d.leadTimeDays,
            notes: d.notes || null,
            createdBy: user.name,
          },
        });
      }
    });
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Không lưu được báo giá NCC" };
  }
  revalidateRfq();
  return { ok: true as const };
}

export async function deleteRfqQuoteAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "WAREHOUSE", "ACCOUNTING"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { ok: false as const, error: "Thiếu báo giá NCC" };
  const quote = await prisma.rfqQuote.findUnique({ where: { id }, include: { rfq: true } });
  if (!quote) return { ok: false as const, error: "Không tìm thấy báo giá NCC" };
  if (quote.rfq.status === "AWARDED") {
    return { ok: false as const, error: "RFQ đã chọn NCC — không thể xoá báo giá." };
  }
  await prisma.rfqQuote.delete({ where: { id } });
  revalidateRfq();
  return { ok: true as const };
}

export async function awardRfqAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const quoteId = String(formData.get("quoteId") ?? "").trim();
  if (!quoteId) return { ok: false as const, error: "Thiếu báo giá NCC cần chọn" };
  const quote = await prisma.rfqQuote.findUnique({
    where: { id: quoteId },
    include: { rfq: true, supplier: true },
  });
  if (!quote) return { ok: false as const, error: "Không tìm thấy báo giá NCC" };
  if (quote.rfq.status === "AWARDED") {
    return { ok: false as const, error: "RFQ đã được chọn nhà cung cấp trước đó" };
  }
  if (quote.rfq.status === "CANCELLED") {
    return { ok: false as const, error: "RFQ đã bị huỷ — không thể chọn nhà cung cấp" };
  }
  if (!(await canAccessProject(user, quote.rfq.projectId))) {
    return { ok: false as const, error: "Bạn chưa được phân công vào dự án này." };
  }
  try {
    await prisma.$transaction(async (tx) => {
      const claimed = await tx.rfq.updateMany({
        where: { id: quote.rfqId, status: { in: ["OPEN", "CLOSED"] } },
        data: { status: "AWARDED" },
      });
      if (claimed.count !== 1) {
        throw new Error("RFQ đã được chọn nhà cung cấp hoặc bị huỷ bởi thao tác khác");
      }
      await tx.rfqQuote.updateMany({ where: { rfqId: quote.rfqId }, data: { isSelected: false } });
      await tx.rfqQuote.update({ where: { id: quote.id }, data: { isSelected: true } });
      await writeAudit(
        {
          actor: user,
          action: "RFQ_AWARDED",
          entityType: "RFQ",
          entityId: quote.rfqId,
          projectId: quote.rfq.projectId,
          summary: `${user.name} chọn NCC ${quote.supplier.name} cho RFQ ${quote.rfq.rfqNo} — ${Math.round(quote.totalAmount).toLocaleString("vi-VN")} đ, giao ${quote.leadTimeDays} ngày`,
          metadata: { rfqNo: quote.rfq.rfqNo, supplierId: quote.supplierId, totalAmount: quote.totalAmount },
        },
        tx
      );
    });
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Không chọn được nhà cung cấp" };
  }
  await notifyRoles(["WAREHOUSE", "ACCOUNTING"], {
    title: `RFQ ${quote.rfq.rfqNo} đã chọn NCC`,
    message: `${quote.supplier.name} — ${Math.round(quote.totalAmount).toLocaleString("vi-VN")} đ. Có thể lập PO theo báo giá đã chọn.`,
    link: `/rfq?q=${encodeURIComponent(quote.rfq.rfqNo)}`,
    level: "SUCCESS",
  });
  revalidateRfq();
  return { ok: true as const, message: `Đã chọn ${quote.supplier.name} cho RFQ ${quote.rfq.rfqNo}` };
}

export async function setRfqStatusAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "PM_SITE", "WAREHOUSE", "ACCOUNTING"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const parsed = z
    .object({ id: z.string().min(1), status: z.enum(["OPEN", "CLOSED", "CANCELLED"]) })
    .safeParse({ id: formData.get("id"), status: formData.get("status") });
  if (!parsed.success) return { ok: false as const, error: "Trạng thái RFQ không hợp lệ" };
  const rfq = await prisma.rfq.findUnique({ where: { id: parsed.data.id } });
  if (!rfq) return { ok: false as const, error: "Không tìm thấy RFQ" };
  if (!(await canAccessProject(user, rfq.projectId))) {
    return { ok: false as const, error: "Bạn chưa được phân công vào dự án này." };
  }
  if (rfq.status === "AWARDED") return { ok: false as const, error: "RFQ đã chọn NCC — không đổi trạng thái được." };
  await prisma.rfq.update({ where: { id: rfq.id }, data: { status: parsed.data.status } });
  revalidateRfq();
  return { ok: true as const };
}

export async function deleteRfqAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { ok: false as const, error: "Thiếu RFQ" };
  const rfq = await prisma.rfq.findUnique({ where: { id } });
  if (!rfq) return { ok: false as const, error: "Không tìm thấy RFQ" };
  if (rfq.status === "AWARDED") return { ok: false as const, error: "RFQ đã chọn NCC — không thể xoá." };
  await prisma.rfq.delete({ where: { id } });
  await writeAudit({
    actor: user,
    action: "RFQ_DELETED",
    entityType: "RFQ",
    entityId: id,
    projectId: rfq.projectId,
    summary: `${user.name} xoá RFQ ${rfq.rfqNo} — ${rfq.title}`,
  });
  revalidateRfq();
  return { ok: true as const };
}
