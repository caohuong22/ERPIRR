"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ACCESS_DENIED_MESSAGE, requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { canAccessProject } from "@/lib/project-access";

const reconcileSchema = z.object({
  paymentId: z.string().min(1, "Thiếu phiếu thu/chi"),
  bankRef: z.string().trim().max(120).optional(),
  reconciledDate: z.string().optional(),
});

export async function reconcilePaymentAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "ACCOUNTING"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };

  const parsed = reconcileSchema.safeParse({
    paymentId: formData.get("paymentId"),
    bankRef: formData.get("bankRef") || undefined,
    reconciledDate: formData.get("reconciledDate") || undefined,
  });
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Dữ liệu đối chiếu không hợp lệ" };
  }
  const d = parsed.data;
  const payment = await prisma.payment.findUnique({ where: { id: d.paymentId } });
  if (!payment) return { ok: false as const, error: "Không tìm thấy phiếu thu/chi" };
  if (!(await canAccessProject(user, payment.projectId))) {
    return { ok: false as const, error: "Bạn chưa được phân công vào dự án này." };
  }
  if (payment.reconciledAt) {
    return { ok: false as const, error: "Phiếu này đã được đối chiếu ngân hàng trước đó" };
  }
  let reconciledAt = new Date();
  if (d.reconciledDate) {
    const dt = new Date(d.reconciledDate);
    if (Number.isNaN(dt.getTime())) return { ok: false as const, error: "Ngày đối chiếu không hợp lệ" };
    reconciledAt = dt;
  }
  const updated = await prisma.payment.updateMany({
    where: { id: payment.id, reconciledAt: null },
    data: { bankRef: d.bankRef || null, reconciledAt, reconciledBy: user.name },
  });
  if (updated.count !== 1) {
    return { ok: false as const, error: "Phiếu này đã được đối chiếu ngân hàng trước đó" };
  }
  await writeAudit({
    actor: user,
    action: "PAYMENT_RECONCILED",
    entityType: "PAYMENT",
    entityId: payment.id,
    projectId: payment.projectId,
    summary: `${user.name} đối chiếu ngân hàng phiếu ${payment.paymentNo} (${Math.round(payment.amount).toLocaleString("vi-VN")} đ)${d.bankRef ? ` — mã GD ${d.bankRef}` : ""}`,
    metadata: { paymentNo: payment.paymentNo, amount: payment.amount, bankRef: d.bankRef ?? null },
  });
  revalidatePath("/reports");
  return { ok: true as const };
}

export async function unreconcilePaymentAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "ACCOUNTING"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const paymentId = String(formData.get("paymentId") ?? "").trim();
  if (!paymentId) return { ok: false as const, error: "Thiếu phiếu thu/chi" };
  const payment = await prisma.payment.findUnique({ where: { id: paymentId } });
  if (!payment) return { ok: false as const, error: "Không tìm thấy phiếu thu/chi" };
  if (!(await canAccessProject(user, payment.projectId))) {
    return { ok: false as const, error: "Bạn chưa được phân công vào dự án này." };
  }
  if (!payment.reconciledAt) return { ok: false as const, error: "Phiếu chưa được đối chiếu" };
  const updated = await prisma.payment.updateMany({
    where: { id: payment.id, reconciledAt: { not: null } },
    data: { bankRef: null, reconciledAt: null, reconciledBy: null },
  });
  if (updated.count !== 1) return { ok: false as const, error: "Phiếu chưa được đối chiếu" };
  await writeAudit({
    actor: user,
    action: "PAYMENT_UNRECONCILED",
    entityType: "PAYMENT",
    entityId: payment.id,
    projectId: payment.projectId,
    summary: `${user.name} bỏ đối chiếu ngân hàng phiếu ${payment.paymentNo}`,
    metadata: { paymentNo: payment.paymentNo },
  });
  revalidatePath("/reports");
  return { ok: true as const };
}
