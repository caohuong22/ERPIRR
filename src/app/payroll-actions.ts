"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ACCESS_DENIED_MESSAGE, requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { nextDocNo } from "@/lib/doc-number";
import { notifyRoles } from "@/lib/notifications";
import { computePayroll } from "@/lib/payroll-calc";
import { getAccessibleProjectIds } from "@/lib/project-access";

function periodsInRange(fromDate: Date, toDate: Date): string[] {
  const periods: string[] = [];
  let y = fromDate.getUTCFullYear();
  let m = fromDate.getUTCMonth();
  const endY = toDate.getUTCFullYear();
  const endM = toDate.getUTCMonth();
  while (y < endY || (y === endY && m <= endM)) {
    periods.push(`${y}-${String(m + 1).padStart(2, "0")}`);
    m += 1;
    if (m >= 12) {
      m = 0;
      y += 1;
    }
  }
  return periods;
}

function revalidatePayroll() {
  revalidatePath("/site-work");
  revalidatePath("/payroll");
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

const leaveSchema = z.object({
  workerId: z.string().min(1, "Chọn nhân công"),
  leaveType: z.enum(["ANNUAL", "SICK", "UNPAID", "OTHER"]).default("ANNUAL"),
  fromDate: z.string().min(1, "Chọn ngày bắt đầu nghỉ"),
  toDate: z.string().min(1, "Chọn ngày kết thúc nghỉ"),
  reason: z.string().trim().max(300).optional(),
});

export async function createLeaveRequestAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "ACCOUNTING", "PM_SITE"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const parsed = leaveSchema.safeParse({
    workerId: formData.get("workerId"),
    leaveType: formData.get("leaveType") || "ANNUAL",
    fromDate: formData.get("fromDate"),
    toDate: formData.get("toDate"),
    reason: formData.get("reason") || undefined,
  });
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Dữ liệu nghỉ phép không hợp lệ" };
  }
  const d = parsed.data;
  const fromDate = new Date(d.fromDate);
  const toDate = new Date(d.toDate);
  if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
    return { ok: false as const, error: "Ngày nghỉ không hợp lệ" };
  }
  if (toDate < fromDate) {
    return { ok: false as const, error: "Ngày kết thúc phải sau ngày bắt đầu" };
  }
  const worker = await prisma.worker.findUnique({ where: { id: d.workerId } });
  if (!worker) return { ok: false as const, error: "Không tìm thấy nhân công" };

  // Vai trò hiện trường chỉ tạo đơn nghỉ cho nhân công thuộc dự án được phân công
  const accessibleProjects = await getAccessibleProjectIds(user);
  if (Array.isArray(accessibleProjects)) {
    const assigned =
      accessibleProjects.length > 0
        ? await prisma.laborTimesheet.findFirst({
            where: { workerId: d.workerId, projectId: { in: accessibleProjects } },
            select: { id: true },
          })
        : null;
    if (!assigned) {
      return { ok: false as const, error: "Nhân công này chưa phát sinh công ở dự án bạn phụ trách." };
    }
  }

  const coveredPeriods = periodsInRange(fromDate, toDate);
  const locked = await prisma.payrollLock.findFirst({
    where: { period: { in: coveredPeriods } },
    select: { period: true },
  });
  if (locked) {
    return { ok: false as const, error: `Kỳ lương ${locked.period} đã khóa — không thể tạo đơn nghỉ phép trong kỳ này.` };
  }

  const days = Math.round((toDate.getTime() - fromDate.getTime()) / 86400000) + 1;
  if (days > 90) return { ok: false as const, error: "Đơn nghỉ phép không được vượt quá 90 ngày" };
  const leave = await prisma.$transaction(async (tx) => {
    const leaveNo = await nextDocNo(tx, "NP", { padStart: 4 });
    return tx.leaveRequest.create({
      data: {
        leaveNo,
        workerId: d.workerId,
        leaveType: d.leaveType,
        fromDate,
        toDate,
        days,
        reason: d.reason || null,
        status: "PENDING",
        createdBy: user.name,
      },
    });
  });
  await notifyRoles(["DIRECTOR", "ACCOUNTING"], {
    title: `Đơn nghỉ phép ${leave.leaveNo}`,
    message: `${worker.fullName} xin nghỉ ${days} ngày (${d.fromDate} → ${d.toDate}) — chờ duyệt.`,
    link: `/payroll?month=${d.fromDate.slice(0, 7)}`,
    level: "WARNING",
  });
  revalidatePayroll();
  return { ok: true as const, message: `Đã gửi đơn nghỉ phép ${leave.leaveNo} (${days} ngày)` };
}

export async function reviewLeaveRequestAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "ACCOUNTING"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const parsed = z
    .object({ id: z.string().min(1), decision: z.enum(["APPROVE", "REJECT"]) })
    .safeParse({ id: formData.get("id"), decision: formData.get("decision") });
  if (!parsed.success) return { ok: false as const, error: "Dữ liệu duyệt nghỉ phép không hợp lệ" };
  const leave = await prisma.leaveRequest.findUnique({ where: { id: parsed.data.id } });
  if (!leave) return { ok: false as const, error: "Không tìm thấy đơn nghỉ phép" };
  if (leave.status !== "PENDING") {
    return { ok: false as const, error: "Đơn nghỉ phép đã được xử lý" };
  }
  const nextStatus = parsed.data.decision === "APPROVE" ? "APPROVED" : "REJECTED";
  const updated = await prisma.leaveRequest.updateMany({
    where: { id: leave.id, status: "PENDING" },
    data: { status: nextStatus, approvedBy: user.name, approvedAt: new Date() },
  });
  if (updated.count !== 1) return { ok: false as const, error: "Đơn nghỉ phép vừa được xử lý bởi người khác" };
  await writeAudit({
    actor: user,
    action: nextStatus === "APPROVED" ? "LEAVE_REQUEST_APPROVED" : "LEAVE_REQUEST_REJECTED",
    entityType: "LEAVE_REQUEST",
    entityId: leave.id,
    summary: `${user.name} ${nextStatus === "APPROVED" ? "duyệt" : "từ chối"} đơn nghỉ phép ${leave.leaveNo} (${leave.days} ngày)`,
    metadata: { leaveNo: leave.leaveNo, workerId: leave.workerId, days: leave.days },
  });
  revalidatePayroll();
  return { ok: true as const };
}

export async function finalizePayrollAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "ACCOUNTING"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const parsed = periodSchema.safeParse({ period: formData.get("period") });
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Kỳ lương không hợp lệ" };
  }
  const period = parsed.data.period;
  const locked = await prisma.payrollLock.findUnique({ where: { period } });
  if (locked) {
    return {
      ok: false as const,
      error: `Kỳ lương ${period} đã khóa bởi ${locked.lockedBy} — mở khóa trước khi chốt lại bảng lương.`,
    };
  }
  const [yearStr, monthStr] = period.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 1));

  const [timesheets, approvedLeaves, workers] = await Promise.all([
    prisma.laborTimesheet.findMany({
      where: {
        workDate: { gte: start, lt: end },
        OR: [{ dsrId: null }, { dsr: { status: "APPROVED" } }],
      },
      include: { worker: true },
    }),
    prisma.leaveRequest.findMany({
      where: {
        status: "APPROVED",
        fromDate: { lt: end },
        toDate: { gte: start },
      },
    }),
    prisma.worker.findMany({ where: { isActive: true } }),
  ]);

  interface Aggregate {
    workUnits: number;
    allowance: number;
    gross: number;
    leaveDays: number;
  }
  const map = new Map<string, Aggregate>();
  const workerById = new Map(workers.map((w) => [w.id, w]));
  for (const ts of timesheets) {
    if (!workerById.has(ts.workerId)) workerById.set(ts.workerId, ts.worker);
    const row = map.get(ts.workerId) ?? { workUnits: 0, allowance: 0, gross: 0, leaveDays: 0 };
    row.workUnits += ts.workUnits;
    row.allowance += ts.siteAllowanceAmount;
    row.gross += ts.computedLaborCost;
    map.set(ts.workerId, row);
  }
  for (const leave of approvedLeaves) {
    const overlapStart = leave.fromDate > start ? leave.fromDate : start;
    const overlapEnd = leave.toDate < new Date(end.getTime() - 1) ? leave.toDate : new Date(end.getTime() - 1);
    const days =
      overlapEnd >= overlapStart
        ? Math.round((overlapEnd.getTime() - overlapStart.getTime()) / 86400000) + 1
        : 0;
    if (days <= 0) continue;
    const row = map.get(leave.workerId) ?? { workUnits: 0, allowance: 0, gross: 0, leaveDays: 0 };
    row.leaveDays += days;
    map.set(leave.workerId, row);
  }

  let count = 0;
  let totalNet = 0;
  let totalTax = 0;
  try {
    await prisma.$transaction(async (tx) => {
      const validWorkerIds: string[] = [];
      for (const [workerId, agg] of map.entries()) {
        const worker = workerById.get(workerId);
        if (!worker) continue;
        validWorkerIds.push(workerId);
        const calc = computePayroll({
          gross: agg.gross,
          insuranceSalary: worker.insuranceSalary,
          dependentCount: worker.dependentCount,
          leaveDays: agg.leaveDays,
        });
        const payload = {
          workUnits: Math.round(agg.workUnits * 100) / 100,
          allowance: Math.round(agg.allowance),
          gross: calc.gross,
          insuranceEmployee: calc.insuranceEmployee,
          insuranceEmployer: calc.insuranceEmployer,
          taxableIncome: calc.taxableIncome,
          personalIncomeTax: calc.personalIncomeTax,
          netPay: calc.netPay,
          leaveDays: agg.leaveDays,
          status: "FINALIZED",
          finalizedBy: user.name,
        };
        await tx.payrollRecord.upsert({
          where: { period_workerId: { period, workerId } },
          create: { period, workerId, ...payload },
          update: payload,
        });
        count += 1;
        totalNet += calc.netPay;
        totalTax += calc.personalIncomeTax;
      }
      await tx.payrollRecord.deleteMany({
        where: { period, workerId: { notIn: validWorkerIds } },
      });
      await writeAudit(
        {
          actor: user,
          action: "PAYROLL_FINALIZED",
          entityType: "PAYROLL_RECORD",
          entityId: period,
          summary: `${user.name} chốt bảng lương kỳ ${period}: ${count} nhân công, thực lĩnh ${Math.round(totalNet).toLocaleString("vi-VN")} đ, thuế TNCN ${Math.round(totalTax).toLocaleString("vi-VN")} đ`,
          metadata: { period, count, totalNet, totalTax },
        },
        tx
      );
    });
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Không chốt được bảng lương" };
  }
  revalidatePayroll();
  return {
    ok: true as const,
    message: `Đã chốt bảng lương kỳ ${period}: ${count} nhân công, thực lĩnh ${Math.round(totalNet).toLocaleString("vi-VN")} đ, TNCN ${Math.round(totalTax).toLocaleString("vi-VN")} đ`,
  };
}
