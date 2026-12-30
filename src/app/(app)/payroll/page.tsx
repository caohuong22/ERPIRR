import Link from "next/link";
import { redirect } from "next/navigation";
import { ExportTableButton } from "@/components/export-table-button";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatDateVi, formatNumber, formatVnd } from "@/lib/format";

export const dynamic = "force-dynamic";

const SHIFT_LABELS: Record<string, string> = {
  FULL_DAY: "Cả ngày",
  MORNING: "Ca sáng",
  AFTERNOON: "Ca chiều",
};

const SETTLEMENT_TYPE_LABELS: Record<string, string> = {
  ADVANCE: "Tạm ứng",
  WEEKLY_PAYOUT: "Chi lương tuần",
  MONTHLY_ALLOCATION: "Phân bổ lương tháng",
  ALLOWANCE_CLAIM: "Phụ cấp / công tác",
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

  const params = await searchParams;
  const { year, month } = parseMonthParam(params.month);
  const periodKey = `${year}-${String(month).padStart(2, "0")}`;
  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 1));

  const [timesheets, settlements, payrollLock] = await Promise.all([
    prisma.laborTimesheet.findMany({
      where: {
        workDate: { gte: start, lt: end },
        OR: [{ dsrId: null }, { dsr: { status: "APPROVED" } }],
      },
      include: {
        worker: { select: { id: true, code: true, fullName: true, workerType: true } },
        project: { select: { code: true, name: true } },
      },
      orderBy: { workDate: "asc" },
    }),
    prisma.laborAdvanceSettlement.findMany({
      where: { paidAt: { gte: start, lt: end } },
      include: {
        worker: { select: { id: true, code: true, fullName: true } },
        project: { select: { code: true, name: true } },
      },
      orderBy: { paidAt: "asc" },
    }),
    prisma.payrollLock.findUnique({ where: { period: periodKey } }),
  ]);

  interface PayrollWorkerRow {
    workerId: string;
    code: string;
    fullName: string;
    workerType: string;
    units: number;
    otHours: number;
    allowance: number;
    gross: number;
    paid: number;
    advances: number;
    remaining: number;
    timesheetCount: number;
    settlementCount: number;
  }

  const byWorker = new Map<string, PayrollWorkerRow>();
  const ensureRow = (w: { id: string; code: string; fullName: string; workerType?: string }) => {
    let row = byWorker.get(w.id);
    if (!row) {
      row = {
        workerId: w.id,
        code: w.code,
        fullName: w.fullName,
        workerType: w.workerType ?? "",
        units: 0,
        otHours: 0,
        allowance: 0,
        gross: 0,
        paid: 0,
        advances: 0,
        remaining: 0,
        timesheetCount: 0,
        settlementCount: 0,
      };
      byWorker.set(w.id, row);
    }
    return row;
  };

  for (const ts of timesheets) {
    const row = ensureRow(ts.worker);
    row.workerType = ts.worker.workerType;
    row.units += ts.workUnits;
    row.otHours += ts.overtimeHours;
    row.allowance += ts.siteAllowanceAmount;
    row.gross += ts.computedLaborCost;
    row.timesheetCount += 1;
  }
  for (const st of settlements) {
    const row = ensureRow(st.worker);
    row.paid += st.netPayableAmount;
    row.settlementCount += 1;
    if (st.txType === "ADVANCE") row.advances += st.netPayableAmount;
  }

  const workerRows = Array.from(byWorker.values())
    .map((r) => ({ ...r, remaining: Math.round((r.gross - r.paid) * 100) / 100 }))
    .sort((a, b) => a.code.localeCompare(b.code));

  const totalGross = workerRows.reduce((s, r) => s + r.gross, 0);
  const totalPaid = workerRows.reduce((s, r) => s + r.paid, 0);
  const totalRemaining = workerRows.reduce((s, r) => s + r.remaining, 0);
  const totalUnits = workerRows.reduce((s, r) => s + r.units, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Bảng lương tháng {String(month).padStart(2, "0")}/{year}</h1>
          <p className="mt-1 text-sm text-slate-500">
            Tổng hợp công &amp; lương theo nhân công từ chấm công đã duyệt (DSR), đối chiếu các phiếu tạm ứng/chi trả trong kỳ.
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

      {payrollLock ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
          Kỳ lương {periodKey} đã được khóa bởi {payrollLock.lockedBy} lúc {formatDateVi(payrollLock.lockedAt)}
          {payrollLock.note ? ` — ${payrollLock.note}` : ""}. Không thể phát sinh DSR/chấm công mới trong kỳ này.
        </p>
      ) : (
        <p className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-500">
          Kỳ lương {periodKey} chưa khóa. Có thể khóa kỳ tại trang{" "}
          <Link href="/site-work" className="font-semibold text-emerald-700 hover:underline">Thi công hàng ngày (DSR)</Link>{" "}
          sau khi chốt bảng lương.
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-slate-500">Tổng lương tính theo công</p>
          <p className="mt-1 text-xl font-bold text-slate-900">{formatVnd(totalGross)}</p>
          <p className="mt-1 text-[11px] text-slate-500">{formatNumber(totalUnits)} công · {timesheets.length} lượt chấm công</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-slate-500">Đã chi trả trong kỳ</p>
          <p className="mt-1 text-xl font-bold text-emerald-700">{formatVnd(totalPaid)}</p>
          <p className="mt-1 text-[11px] text-slate-500">{settlements.length} phiếu tạm ứng / chi lương</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-slate-500">Còn phải chi / quyết toán (tạm tính)</p>
          <p className={`mt-1 text-xl font-bold ${totalRemaining > 0 ? "text-amber-600" : "text-slate-900"}`}>{formatVnd(totalRemaining)}</p>
          <p className="mt-1 text-[11px] text-slate-500">= Lương tính theo công − phiếu đã chi trong kỳ</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-slate-500">Nhân công có phát sinh</p>
          <p className="mt-1 text-xl font-bold text-slate-900">{workerRows.length}</p>
          <p className="mt-1 text-[11px] text-slate-500">Gồm cả nhân công chỉ có phiếu tạm ứng</p>
        </div>
      </div>

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">Tổng hợp lương theo nhân công</h2>
          <ExportTableButton
            fileName={`ERPIRR-Bang-luong-${periodKey}`}
            sheetName="BangLuong"
            headers={["Mã thợ", "Họ tên", "Loại", "Tổng công", "Tăng ca (h)", "Phụ cấp", "Lương tính theo công", "Đã chi trả", "Trong đó tạm ứng", "Còn lại tạm tính"]}
            rows={workerRows.map((r) => [
              r.code,
              r.fullName,
              r.workerType === "INTERNAL_TECH" ? "Nội bộ" : "Công nhật",
              r.units,
              r.otHours,
              Math.round(r.allowance),
              Math.round(r.gross),
              Math.round(r.paid),
              Math.round(r.advances),
              Math.round(r.remaining),
            ])}
          />
        </div>
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[980px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Mã / Họ tên</th>
                <th className="px-4 py-2.5">Loại</th>
                <th className="px-4 py-2.5 text-right">Công</th>
                <th className="px-4 py-2.5 text-right">OT (h)</th>
                <th className="px-4 py-2.5 text-right">Phụ cấp</th>
                <th className="px-4 py-2.5 text-right">Lương tính theo công</th>
                <th className="px-4 py-2.5 text-right">Đã chi trả</th>
                <th className="px-4 py-2.5 text-right">Còn lại tạm tính</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {workerRows.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500">Chưa có chấm công đã duyệt hoặc phiếu chi nào trong kỳ này.</td>
                </tr>
              )}
              {workerRows.map((r) => (
                <tr key={r.workerId}>
                  <td className="px-4 py-2.5">
                    <p className="font-mono text-[11px] font-bold text-emerald-700">{r.code}</p>
                    <p className="text-xs font-semibold text-slate-900">{r.fullName}</p>
                  </td>
                  <td className="px-4 py-2.5 text-xs text-slate-600">{r.workerType === "INTERNAL_TECH" ? "Nội bộ" : "Công nhật"}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{formatNumber(r.units)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{formatNumber(r.otHours)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{formatVnd(r.allowance)}</td>
                  <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{formatVnd(r.gross)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-emerald-700">
                    {formatVnd(r.paid)}
                    {r.advances > 0 && <p className="text-[10px] text-slate-400">tạm ứng {formatVnd(r.advances)}</p>}
                  </td>
                  <td className={`px-4 py-2.5 text-right font-semibold tabular-nums ${r.remaining > 0 ? "text-amber-700" : r.remaining < 0 ? "text-rose-600" : "text-slate-500"}`}>
                    {formatVnd(r.remaining)}
                  </td>
                </tr>
              ))}
            </tbody>
            {workerRows.length > 0 && (
              <tfoot className="bg-slate-50 text-xs font-semibold text-slate-800">
                <tr>
                  <td colSpan={5} className="px-4 py-2.5 text-right">TỔNG CỘNG</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{formatVnd(totalGross)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{formatVnd(totalPaid)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{formatVnd(totalRemaining)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        <p className="text-[11px] text-slate-500">
          Lưu ý: cột “Lương tính theo công” là chi phí lương theo chấm công đã duyệt (gồm lương/công nhật + phụ cấp + tăng ca),
          chưa tự động trừ BHXH/BHYT/BHTN và thuế TNCN. Cột “Đã chi trả” gồm tạm ứng và các phiếu chi lương trong kỳ.
        </p>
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
      </section>
    </div>
  );
}
