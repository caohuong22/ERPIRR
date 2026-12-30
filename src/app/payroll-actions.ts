"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ACCESS_DENIED_MESSAGE, requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { prisma } from "@/lib/db";

function revalidatePayroll() {
  revalidatePath("/site-work");
  revalidatePath("/");
  revalidatePath("/workforce");
}

const periodSchema = z.object({
  period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Kỳ lương phải có dạng YYYY-MM"),
  note: z.string().max(300).optional(),
});

export async function lockPayrollPeriodAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "ACCOUNTING"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };

  const parsed = periodSchema.safeParse({
    period: formData.get("period"),
    note: formData.get("note") || undefined,
  });
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Kỳ lương không hợp lệ" };
  }
  const d = parsed.data;
  const existing = await prisma.payrollLock.findUnique({ where: { period: d.period } });
  if (existing) return { ok: false as const, error: `Kỳ lương ${d.period} đã được khóa trước đó` };

  await prisma.payrollLock.create({
    data: { period: d.period, lockedBy: user.name, note: d.note?.trim() || null },
  });
  await writeAudit({
    actor: user,
    action: "PAYROLL_PERIOD_LOCKED",
    entityType: "PAYROLL_LOCK",
    entityId: d.period,
    summary: `${user.name} khóa kỳ lương ${d.period}${d.note ? ` — ${d.note.trim()}` : ""}`,
  });
  revalidatePayroll();
  return { ok: true as const, message: `Đã khóa kỳ lương ${d.period}: không thể tạo DSR/chấm công mới trong kỳ.` };
}

export async function unlockPayrollPeriodAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };

  const parsed = periodSchema.safeParse({ period: formData.get("period") });
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Kỳ lương không hợp lệ" };
  }
  const deleted = await prisma.payrollLock.deleteMany({ where: { period: parsed.data.period } });
  if (deleted.count === 0) {
    return { ok: false as const, error: `Kỳ lương ${parsed.data.period} chưa bị khóa` };
  }
  await writeAudit({
    actor: user,
    action: "PAYROLL_PERIOD_UNLOCKED",
    entityType: "PAYROLL_LOCK",
    entityId: parsed.data.period,
    summary: `${user.name} mở khóa kỳ lương ${parsed.data.period}`,
  });
  revalidatePayroll();
  return { ok: true as const, message: `Đã mở khóa kỳ lương ${parsed.data.period}.` };
}
