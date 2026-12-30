import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionButton, EditModalButton } from "@/components/edit-modal";
import { ExportTableButton } from "@/components/export-table-button";
import {
  createLeaveRequestAction,
  finalizePayrollAction,
  reviewLeaveRequestAction,
} from "@/app/payroll-actions";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatDateVi, formatNumber, formatVnd } from "@/lib/format";
import { computePayroll, PAYROLL_RATES } from "@/lib/payroll-calc";

export const dynamic = "force-dynamic";

const SETTLEMENT_TYPE_LABELS: Record<string, string> = {
  ADVANCE: "Tạm ứng",
  WEEKLY_PAYOUT: "Chi lương tuần",
  MONTHLY_ALLOCATION: "Phân bổ lương tháng",
  ALLOWANCE_CLAIM: "Phụ cấp / công tác",
};

const LEAVE_TYPE_LABELS: Record<string, string> = {
  ANNUAL: "Phép năm",
  SICK: "Nghỉ ốm",
  UNPAID: "Nghỉ không lương",
  OTHER: "Khác",
};

const CONTRACT_TYPE_LABELS: Record<string, string> = {
  PROBATION: "Thử việc",
  FIXED: "Hợp đồng xác định thời hạn",
  INDEFINITE: "Hợp đồng không xác định thời hạn",
  SEASONAL: "Thời vụ",
};

function parseMonthParam(raw: string | undefined): { year: number; month: number } {
  const now = new Date();
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(raw ?? "");
  if (match) return { year: Number(match[1]), month: Number(match[2]) };
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

export default async function PayrollPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login?next=/payroll");
  if (session.user.role !== "DIRECTOR" && session.user.role !== "ACCOUNTING") {
    redirect("/");
  }
  const canReview = session.user.role === "DIRECTOR" || session.user.role === "ACCOUNTING";

  const params = await searchParams;
  const { year, month } = parseMonthParam(params.month);
  const periodKey = `${year}-${String(month).padStart(2, "0")}`;
  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 1));
  const monthEndInclusive = new Date(end.getTime() - 1);

  const workerSelect = {
    id: true,
    code: true,
    fullName: true,
    workerType: true,
    insuranceSalary: true,
    dependentCount: true,
    monthlyBaseSalary: true,
    contractNo: true,
    contractType: true,
  } as const;

  const [timesheets, settlements, payrollLock, leaveRequests, workers, payrollRecords] =
    await Promise.all([
      prisma.laborTimesheet.findMany({
        where: {
          workDate: { gte: start, lt: end },
          OR: [{ dsrId: null }, { dsr: { status: "APPROVED" } }],
        },
        include: {
          worker: { select: workerSelect },
          project: { select: { code: true, name: true } },
        },
        orderBy: { workDate: "asc" },
      }),
      prisma.laborAdvanceSettlement.findMany({
        where: { paidAt: { gte: start, lt: end } },
        include: {
          worker: { select: workerSelect },
          project: { select: { code: true, name: true } },
        },
        orderBy: { paidAt: "asc" },
      }),
      prisma.payrollLock.findUnique({ where: { period: periodKey } }),
      prisma.leaveRequest.findMany({
        where: { fromDate: { lt: end }, toDate: { gte: start } },
        include: { worker: { select: { id: true, code: true, fullName: true } } },
        orderBy: { createdAt: "desc" },
      }),
      prisma.worker.findMany({
        where: { isActive: true },
        select: workerSelect,
        orderBy: { code: "asc" },
      }),
      prisma.payrollRecord.findMany({ where: { period: periodKey } }),
    ]);

  interface PayrollWorkerRow {
    workerId: string;
    code: string;
    fullName: string;
    workerType: string;
    contractType: string;
    contractNo: string | null;
    units: number;
    otHours: number;
    allowance: number;
    gross: number;
    insuranceBase: number;
    insuranceEmployee: number;
    insuranceEmployer: number;
    taxableIncome: number;
    personalIncomeTax: number;
    netPay: number;
    paid: number;
    advances: number;
    remaining: number;
    leaveDays: number;
    timesheetCount: number;
    settlementCount: number;
  }

  const byWorker = new Map<string, PayrollWorkerRow>();
  const ensureRow = (w: {
    id: string;
    code: string;
    fullName: string;
    workerType?: string;
    contractType?: string;
    contractNo?: string | null;
  }) => {
    let row = byWorker.get(w.id);
    if (!row) {
      row = {
        workerId: w.id,
        code: w.code,
        fullName: w.fullName,
        workerType: w.workerType ?? "",
        contractType: w.contractType ?? "INDEFINITE",
        contractNo: w.contractNo ?? null,
        units: 0,
        otHours: 0,
        allowance: 0,
        gross: 0,
        insuranceBase: 0,
        insuranceEmployee: 0,
        insuranceEmployer: 0,
        taxableIncome: 0,
        personalIncomeTax: 0,
        netPay: 0,
        paid: 0,
        advances: 0,
        remaining: 0,
        leaveDays: 0,
        timesheetCount: 0,
        settlementCount: 0,
      };
      byWorker.set(w.id, row);
    }
    return row;
  };

  const workerMeta = new Map<string, (typeof workers)[number]>();
  for (const w of workers) workerMeta.set(w.id, w);

  for (const ts of timesheets) {
    const row = ensureRow(ts.worker);
    row.workerType = ts.worker.workerType;
    row.units += ts.workUnits;
    row.otHours += ts.overtimeHours;
    row.allowance += ts.siteAllowanceAmount;
    row.gross += ts.computedLaborCost;
    row.timesheetCount += 1;
  }
  for (const leave of leaveRequests) {
    if (leave.status !== "APPROVED") continue;
    const overlapStart = leave.fromDate > start ? leave.fromDate : start;
    const overlapEnd = leave.toDate < monthEndInclusive ? leave.toDate : monthEndInclusive;
    const days =
      overlapEnd >= overlapStart
        ? Math.round((overlapEnd.getTime() - overlapStart.getTime()) / 86400000) + 1
        : 0;
    if (days <= 0) continue;
    const meta = workerMeta.get(leave.workerId) ?? leave.worker;
    const row = ensureRow(meta);
    row.leaveDays += days;
  }
  for (const st of settlements) {
    const row = ensureRow(st.worker);
    row.paid += st.netPayableAmount;
    row.settlementCount += 1;
    if (st.txType === "ADVANCE") row.advances += st.netPayableAmount;
  }

  const workerRows = Array.from(byWorker.values()).map((r) => {
    const meta = workerMeta.get(r.workerId);
    const calc = computePayroll({
      gross: r.gross,
      insuranceSalary: meta?.insuranceSalary ?? 0,
      dependentCount: meta?.dependentCount ?? 0,
      leaveDays: r.leaveDays,
    });
    return {
      ...r,
      contractType: meta?.contractType ?? r.contractType,
      contractNo: meta?.contractNo ?? r.contractNo,
      insuranceBase: calc.insuranceBase,
      insuranceEmployee: calc.insuranceEmployee,
      insuranceEmployer: calc.insuranceEmployer,
      taxableIncome: calc.taxableIncome,
      personalIncomeTax: calc.personalIncomeTax,
      netPay: calc.netPay,
      remaining: Math.round((calc.netPay - r.paid) * 100) / 100,
    };
  });
  workerRows.sort((a, b) => a.code.localeCompare(b.code));

  const totalGross = workerRows.reduce((s, r) => s + r.gross, 0);
  const totalPaid = workerRows.reduce((s, r) => s + r.paid, 0);
  const totalNet = workerRows.reduce((s, r) => s + r.netPay, 0);
  const totalInsurance = workerRows.reduce((s, r) => s + r.insuranceEmployee, 0);
  const totalTax = workerRows.reduce((s, r) => s + r.personalIncomeTax, 0);
  const totalRemaining = workerRows.reduce((s, r) => s + r.remaining, 0);
  const totalUnits = workerRows.reduce((s, r) => s + r.units, 0);
  const pendingLeaves = leaveRequests.filter((l) => l.status === "PENDING");
  const finalizedCount = payrollRecords.length;
  const workerOptions = workers.map((w) => ({ value: w.id, label: `${w.code} — ${w.fullName}` }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Bảng lương tháng {String(month).padStart(2, "0")}/{year}</h1>
          <p className="mt-1 text-sm text-slate-500">
            Tổng hợp công &amp; lương theo nhân công từ chấm công đã duyệt (DSR), tính BHXH/BHYT/BHTN, thuế TNCN, nghỉ phép và đối chiếu phiếu tạm ứng/chi trả trong kỳ.
          </p>
        </div>
        <form method="get" className="flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-white p-3 text-xs shadow-xs">
          <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-600">
            Kỳ lương
            <input type="month" name="month" defaultValue={periodKey} className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs" />
          </label>
          <button type="submit" className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700">
            Xem kỳ
          </button>
          <Link
            href={`/api/timesheets/export?month=${periodKey}`}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Xuất chi tiết chấm công
          </Link>
        </form>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {payrollLock ? (
          <p className="flex-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
            Kỳ lương {periodKey} đã được khóa bởi {payrollLock.lockedBy} lúc {formatDateVi(payrollLock.lockedAt)}
            {payrollLock.note ? ` — ${payrollLock.note}` : ""}. Không thể phát sinh DSR/chấm công mới trong kỳ này.
          </p>
        ) : (
          <p className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-500">
            Kỳ lương {periodKey} chưa khóa. Có thể khóa kỳ tại trang{" "}
            <Link href="/site-work" className="font-semibold text-emerald-700 hover:underline">Thi công hàng ngày (DSR)</Link>{" "}
            sau khi chốt bảng lương.
          </p>
        )}
        {canReview && (
          <>
            <ActionButton
              action={finalizePayrollAction}
              fields={{ period: periodKey }}
              label={finalizedCount > 0 ? `Chốt lại bảng lương (${finalizedCount} CN)` : "Chốt bảng lương kỳ này"}
              confirmText={`Chốt bảng lương kỳ ${periodKey}? Bản chốt sẽ lưu cứng lương, BHXH, thuế TNCN & thực lĩnh theo công đã duyệt hiện tại.`}
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
            />
          </>
        )}
      </div>
      {finalizedCount > 0 && (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
          Đã chốt bảng lương kỳ {periodKey} cho {finalizedCount} nhân công
          {payrollRecords[0] ? ` (người chốt gần nhất: ${payrollRecords[0].finalizedBy})` : ""}. Bảng dưới hiển thị số liệu tính trực tiếp; bản chốt lưu trong hồ sơ kỳ.
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-slate-500">Tổng lương tính theo công</p>
          <p className="mt-1 text-xl font-bold text-slate-900">{formatVnd(totalGross)}</p>
          <p className="mt-1 text-[11px] text-slate-500">{formatNumber(totalUnits)} công · {timesheets.length} lượt chấm công</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-slate-500">BHXH/BHYT/BHTN NLĐ (10,5%) + Thuế TNCN</p>
          <p className="mt-1 text-xl font-bold text-amber-700">{formatVnd(totalInsurance + totalTax)}</p>
          <p className="mt-1 text-[11px] text-slate-500">Bảo hiểm {formatVnd(totalInsurance)} · Thuế {formatVnd(totalTax)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-slate-500">Thực lĩnh ròng</p>
          <p className="mt-1 text-xl font-bold text-emerald-700">{formatVnd(totalNet)}</p>
          <p className="mt-1 text-[11px] text-slate-500">= Lương tính theo công − BHXH NLĐ − Thuế TNCN</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-slate-500">Đã chi trả / Còn lại tạm tính</p>
          <p className="mt-1 text-xl font-bold text-slate-900">{formatVnd(totalPaid)}</p>
          <p className={`mt-1 text-[11px] font-medium ${totalRemaining > 0 ? "text-amber-700" : "text-slate-500"}`}>
            Còn lại {formatVnd(totalRemaining)} · {settlements.length} phiếu chi
          </p>
        </div>
      </div>

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Tổng hợp lương theo nhân công ({workerRows.length})</h2>
            <p className="text-[11px] text-slate-500">
              BHXH/BHYT/BHTN: NLĐ {Math.round(PAYROLL_RATES.employeeInsuranceRate * 1000) / 10}% · DN {Math.round(PAYROLL_RATES.employerInsuranceRate * 1000) / 10}% trên lương đóng BHXH (trần 20 × lương cơ sở); giảm trừ bản thân {formatVnd(PAYROLL_RATES.personalDeduction)} + {formatVnd(PAYROLL_RATES.dependentDeduction)}/người phụ thuộc.
            </p>
          </div>
          <ExportTableButton
            fileName={`ERPIRR-Bang-luong-${periodKey}`}
            sheetName="BangLuong"
            headers={[
              "Mã thợ",
              "Họ tên",
              "Loại",
              "Hợp đồng",
              "Tổng công",
              "Tăng ca (h)",
              "Phụ cấp",
              "Lương tính theo công",
              "BHXH/BHYT/BHTN NLĐ",
              "Thuế TNCN",
              "Thực lĩnh",
              "Đã chi trả",
              "Trong đó tạm ứng",
              "Còn lại tạm tính",
              "Ngày nghỉ",
            ]}
            rows={workerRows.map((r) => [
              r.code,
              r.fullName,
              r.workerType === "INTERNAL_TECH" ? "Nội bộ" : "Công nhật",
              r.contractNo ? `${r.contractNo} (${r.contractType})` : r.contractType,
              r.units,
              r.otHours,
              Math.round(r.allowance),
              Math.round(r.gross),
              Math.round(r.insuranceEmployee),
              Math.round(r.personalIncomeTax),
              Math.round(r.netPay),
              Math.round(r.paid),
              Math.round(r.advances),
              Math.round(r.remaining),
              r.leaveDays,
            ])}
          />
        </div>
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[1250px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2.5">Mã / Họ tên</th>
                <th className="px-3 py-2.5">Loại / HĐ</th>
                <th className="px-3 py-2.5 text-right">Công</th>
                <th className="px-3 py-2.5 text-right">OT (h)</th>
                <th className="px-3 py-2.5 text-right">Phụ cấp</th>
                <th className="px-3 py-2.5 text-right">Lương theo công</th>
                <th className="px-3 py-2.5 text-right">BHXH/BHYT/BHTN</th>
                <th className="px-3 py-2.5 text-right">Thuế TNCN</th>
                <th className="px-3 py-2.5 text-right">Thực lĩnh</th>
                <th className="px-3 py-2.5 text-right">Đã chi trả</th>
                <th className="px-3 py-2.5 text-right">Còn lại tạm tính</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {workerRows.length === 0 && (
                <tr>
                  <td colSpan={11} className="px-4 py-8 text-center text-slate-500">Chưa có chấm công đã duyệt hoặc phiếu chi nào trong kỳ này.</td>
                </tr>
              )}
              {workerRows.map((r) => (
                <tr key={r.workerId} className="text-xs">
                  <td className="px-3 py-2.5">
                    <p className="font-mono text-[11px] font-bold text-emerald-700">{r.code}</p>
                    <p className="text-xs font-semibold text-slate-900">{r.fullName}</p>
                    {r.leaveDays > 0 && <p className="text-[10px] text-sky-600">Nghỉ phép {r.leaveDays} ngày</p>}
                  </td>
                  <td className="px-3 py-2.5 text-slate-600">
                    <p>{r.workerType === "INTERNAL_TECH" ? "Nội bộ" : "Công nhật"}</p>
                    <p className="text-[10px] text-slate-500">
                      {r.contractType === "INDEFINITE" ? "HĐ không xác định thời hạn" : r.contractType}
                      {r.contractNo ? ` · ${r.contractNo}` : ""}
                    </p>
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{formatNumber(r.units)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{formatNumber(r.otHours)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{formatVnd(r.allowance)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums font-medium">{formatVnd(r.gross)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-amber-700">
                    {formatVnd(r.insuranceEmployee)}
                    <p className="text-[10px] text-slate-400">DN {formatVnd(r.insuranceEmployer)}</p>
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-rose-600">{formatVnd(r.personalIncomeTax)}</td>
                  <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-emerald-700">{formatVnd(r.netPay)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {formatVnd(r.paid)}
                    {r.advances > 0 && <p className="text-[10px] text-slate-400">tạm ứng {formatVnd(r.advances)}</p>}
                  </td>
                  <td className={`px-3 py-2.5 text-right font-semibold tabular-nums ${r.remaining > 0 ? "text-amber-700" : r.remaining < 0 ? "text-rose-600" : "text-slate-500"}`}>
                    {formatVnd(r.remaining)}
                  </td>
                </tr>
              ))}
            </tbody>
            {workerRows.length > 0 && (
              <tfoot className="bg-slate-50 text-xs font-semibold text-slate-800">
                <tr>
                  <td colSpan={5} className="px-3 py-2.5 text-right">TỔNG CỘNG</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{formatVnd(totalGross)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{formatVnd(totalInsurance)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{formatVnd(totalTax)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{formatVnd(totalNet)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{formatVnd(totalPaid)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{formatVnd(totalRemaining)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Nghỉ phép trong kỳ ({leaveRequests.length})</h2>
            <p className="text-[11px] text-slate-500">Đơn đã duyệt được cộng ngày nghỉ vào bảng lương; duyệt/từ chối đơn chờ tại đây.</p>
          </div>
          <EditModalButton
            title="Tạo đơn nghỉ phép"
            action={createLeaveRequestAction}
            fields={[
              { name: "workerId", label: "Nhân công *", type: "select", options: workerOptions, required: true, fullWidth: true },
              {
                name: "leaveType",
                label: "Loại nghỉ *",
                type: "select",
                options: Object.entries(LEAVE_TYPE_LABELS).map(([value, label]) => ({ value, label })),
                defaultValue: "ANNUAL",
                required: true,
              },
              { name: "fromDate", label: "Từ ngày *", type: "date", required: true },
              { name: "toDate", label: "Đến ngày *", type: "date", required: true },
              { name: "reason", label: "Lý do", type: "textarea", fullWidth: true },
            ]}
            triggerLabel="+ Đơn nghỉ phép"
            triggerClassName="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
            submitLabel="Gửi đơn"
            showIcon={false}
          />
        </div>
        {pendingLeaves.length > 0 && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] font-medium text-amber-800">
            Có {pendingLeaves.length} đơn nghỉ phép đang chờ duyệt.
          </p>
        )}
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[900px] text-left text-xs">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2">Số đơn</th>
                <th className="px-3 py-2">Nhân công</th>
                <th className="px-3 py-2">Loại nghỉ</th>
                <th className="px-3 py-2">Từ ngày</th>
                <th className="px-3 py-2">Đến ngày</th>
                <th className="px-3 py-2 text-right">Số ngày</th>
                <th className="px-3 py-2">Lý do</th>
                <th className="px-3 py-2">Trạng thái</th>
                <th className="px-3 py-2 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {leaveRequests.length === 0 && (
                <tr><td colSpan={9} className="px-3 py-6 text-center text-slate-500">Chưa có đơn nghỉ phép nào trong kỳ.</td></tr>
              )}
              {leaveRequests.map((l) => (
                <tr key={l.id}>
                  <td className="px-3 py-2 font-mono font-bold text-slate-800">{l.leaveNo}</td>
                  <td className="px-3 py-2 text-slate-800">{l.worker.fullName} <span className="text-slate-400">({l.worker.code})</span></td>
                  <td className="px-3 py-2 text-slate-600">{LEAVE_TYPE_LABELS[l.leaveType] ?? l.leaveType}</td>
                  <td className="px-3 py-2 text-slate-600">{formatDateVi(l.fromDate)}</td>
                  <td className="px-3 py-2 text-slate-600">{formatDateVi(l.toDate)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatNumber(l.days)}</td>
                  <td className="px-3 py-2 text-slate-600">{l.reason ?? "—"}</td>
                  <td className="px-3 py-2">
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                        l.status === "APPROVED"
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                          : l.status === "REJECTED"
                            ? "border-rose-200 bg-rose-50 text-rose-700"
                            : "border-amber-200 bg-amber-50 text-amber-700"
                      }`}
                    >
                      {l.status === "APPROVED" ? "Đã duyệt" : l.status === "REJECTED" ? "Từ chối" : "Chờ duyệt"}
                    </span>
                    {l.approvedBy && <p className="mt-0.5 text-[10px] text-slate-400">{l.approvedBy}</p>}
                  </td>
                  <td className="px-3 py-2 text-right">
                    {l.status === "PENDING" && canReview && (
                      <div className="flex justify-end gap-1.5">
                        <ActionButton
                          action={reviewLeaveRequestAction}
                          fields={{ id: l.id, decision: "APPROVE" }}
                          label="Duyệt"
                          className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                        />
                        <ActionButton
                          action={reviewLeaveRequestAction}
                          fields={{ id: l.id, decision: "REJECT" }}
                          label="Từ chối"
                          confirmText={`Từ chối đơn nghỉ ${l.leaveNo}?`}
                          className="rounded-md border border-rose-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-rose-600 hover:bg-rose-50"
                        />
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-slate-900">Phiếu tạm ứng / chi trả lương trong kỳ ({settlements.length})</h2>
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Số phiếu</th>
                <th className="px-4 py-2.5">Nhân công</th>
                <th className="px-4 py-2.5">Dự án</th>
                <th className="px-4 py-2.5">Loại</th>
                <th className="px-4 py-2.5 text-right">Tổng tiền</th>
                <th className="px-4 py-2.5 text-right">Khấu trừ tạm ứng cũ</th>
                <th className="px-4 py-2.5 text-right">Thực chi</th>
                <th className="px-4 py-2.5">Ngày chi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {settlements.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500">Không có phiếu chi lương / tạm ứng trong kỳ.</td>
                </tr>
              )}
              {settlements.map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-2.5 font-mono text-xs font-bold text-slate-800">{s.docNo}</td>
                  <td className="px-4 py-2.5 text-slate-800">{s.worker.fullName} <span className="text-[11px] text-slate-400">({s.worker.code})</span></td>
                  <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{s.project.code}</td>
                  <td className="px-4 py-2.5 text-xs text-slate-600">{SETTLEMENT_TYPE_LABELS[s.txType] ?? s.txType}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{formatVnd(s.grossAmount)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{formatVnd(s.deductedAdvanceAmount)}</td>
                  <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-emerald-700">{formatVnd(s.netPayableAmount)}</td>
                  <td className="px-4 py-2.5 text-xs text-slate-600">{formatDateVi(s.paidAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-slate-500">
          Lưu ý: BHXH/BHYT/BHTN và thuế TNCN là bản tính theo tỷ lệ &amp; biểu thuế hiện hành cấu hình tại hệ thống; cần đối chiếu với quyết toán lương/BHXH thực tế của kế toán.
        </p>
      </section>
    </div>
  );
}
