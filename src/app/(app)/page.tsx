import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  CircleDollarSign,
  ClipboardCheck,
  HardHat,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { ProjectCreateForm } from "@/components/project-create-form";
import { StatusBadge } from "@/components/status-badge";
import { getSession } from "@/lib/auth";
import { formatCompactVnd, formatDateVi, formatNumber, formatVnd } from "@/lib/format";
import { getAccessibleProjectIds } from "@/lib/project-access";
import { getDashboardOverview } from "@/lib/queries/erp-queries";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const accessibleProjectIds = await getAccessibleProjectIds(session.user);
  const { projectRows, totals, recentDsrs, qaqcCount, customers, provinces } =
    await getDashboardOverview(accessibleProjectIds);

  const overallMargin =
    totals.totalRevenue > 0
      ? Math.round((totals.totalGrossProfit / totals.totalRevenue) * 1000) / 10
      : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Trung tâm Điều hành Dự án & P&L
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Theo dõi đồng thời tiến độ hiện trường, chi phí vật tư/nhân công và dòng tiền từng công trình tưới.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/reports/projects/export"
            className="inline-flex items-center rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
          >
            Xuất Excel P&amp;L dự án
          </a>
          <ProjectCreateForm customers={customers} provinces={provinces} />
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Giá trị Hợp đồng (+VO)
            </span>
            <CircleDollarSign className="h-5 w-5 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {formatCompactVnd(totals.totalRevenue)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {projectRows.length} dự án đang theo dõi
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Chi phí Thực tế (Ròng)
            </span>
            <HardHat className="h-5 w-5 text-amber-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {formatCompactVnd(totals.totalActualCost)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Vật tư (đã trừ thu hồi) + Lương + Ca máy
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Lãi gộp Real-time
            </span>
            <TrendingUp className="h-5 w-5 text-sky-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-emerald-700">
            {formatCompactVnd(totals.totalGrossProfit)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Biên lãi gộp bình quân: <strong>{overallMargin}%</strong>
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Dòng tiền Ròng (Thu - Chi)
            </span>
            <Wallet className="h-5 w-5 text-indigo-600" />
          </div>
          <p
            className={`mt-2 text-2xl font-bold ${
              totals.totalNetCashflow >= 0 ? "text-emerald-700" : "text-rose-600"
            }`}
          >
            {formatCompactVnd(totals.totalNetCashflow)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Hồ sơ QA/QC MEPF đã lập: <strong>{qaqcCount} biên bản</strong>
          </p>
        </div>
      </div>

      {/* Project P&L & Cashflow Table */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Danh sách Dự án & Hiệu quả Tài chính (P&L / Dòng tiền)
            </h2>
            <p className="text-xs text-slate-500">
              Bấm vào tên dự án để mở Zone thủy lực, BOQ phân cấp MEPF, rã vật tư Kit và kiểm soát ngân sách.
            </p>
          </div>
          <Link
            href="/projects"
            className="text-xs font-semibold text-emerald-700 hover:text-emerald-800"
          >
            Xem tất cả →
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <th className="px-4 py-3">Dự án / Khách hàng</th>
                <th className="px-4 py-3">Mảng & Trạng thái</th>
                <th className="px-4 py-3 text-right">Tiến độ</th>
                <th className="px-4 py-3 text-right">Hợp đồng (+VO)</th>
                <th className="px-4 py-3 text-right">Chi phí thực tế</th>
                <th className="px-4 py-3 text-right">Lãi gộp (Margin)</th>
                <th className="px-4 py-3 text-right">Dòng tiền ròng</th>
                <th className="px-4 py-3 text-right">Chi tiết</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {projectRows.map((row) => {
                const hasOverBudget = row.finance.budgetVariances.some(
                  (b) => b.alertStatus === "OVER_BUDGET"
                );
                return (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3.5">
                      <Link
                        href={`/projects/${row.id}`}
                        className="font-semibold text-slate-900 hover:text-emerald-700"
                      >
                        {row.code} — {row.name}
                      </Link>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {row.customerName} • {formatNumber(row.totalAreaM2)} m²
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap gap-1.5">
                        <StatusBadge value={row.segment} />
                        <StatusBadge value={row.status} />
                        {hasOverBudget && <StatusBadge value="OVER_BUDGET" />}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-right font-medium text-slate-800">
                      {row.avgProgressPct}%
                    </td>
                    <td className="px-4 py-3.5 text-right font-medium text-slate-900">
                      {formatVnd(row.finance.contractRevenue)}
                    </td>
                    <td className="px-4 py-3.5 text-right text-slate-700">
                      {formatVnd(row.finance.totalActualCost)}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <span className="font-semibold text-emerald-700">
                        {formatVnd(row.finance.grossProfit)}
                      </span>
                      <div className="text-xs text-slate-500">
                        {row.finance.grossMarginPct}%
                      </div>
                    </td>
                    <td
                      className={`px-4 py-3.5 text-right font-semibold ${
                        row.finance.netCashflow >= 0
                          ? "text-emerald-700"
                          : "text-rose-600"
                      }`}
                    >
                      {formatVnd(row.finance.netCashflow)}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <Link
                        href={`/projects/${row.id}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <span>Mở</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Bottom 2 Columns: Recent Daily Site Reports + Quick Actions */}
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">
              Nhật ký Công tác & Nhân công Hiện trường Gần nhất (DSR)
            </h2>
            <Link
              href="/site-work"
              className="text-xs font-semibold text-emerald-700 hover:underline"
            >
              Nhập báo cáo ngày →
            </Link>
          </div>
          <div className="space-y-3">
            {recentDsrs.map((dsr) => {
              const dayLaborCost = dsr.timesheets.reduce(
                (s, t) => s + t.computedLaborCost,
                0
              );
              return (
                <div
                  key={dsr.id}
                  className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-semibold text-slate-900">
                      {dsr.reportNo} • {dsr.project.code} ({formatDateVi(dsr.reportDate)})
                    </div>
                    <div className="text-xs font-medium text-emerald-700">
                      {dsr.timesheets.length} lượt chấm công • Chi phí nhân công:{" "}
                      {formatVnd(dayLaborCost)}
                    </div>
                  </div>
                  <ul className="mt-2 space-y-1 text-xs text-slate-600">
                    {dsr.workLogs.map((wl) => (
                      <li key={wl.id} className="flex items-center justify-between">
                        <span>• {wl.workTitle}</span>
                        <span className="font-semibold text-slate-800">
                          +{formatNumber(wl.qtyDoneToday)} {wl.uom}
                        </span>
                      </li>
                    ))}
                  </ul>
                  {dsr.issuesBlockers && (
                    <p className="mt-2 rounded bg-amber-50 px-2.5 py-1 text-xs text-amber-800">
                      Vướng mắc: {dsr.issuesBlockers}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="mb-3 text-base font-semibold text-slate-900">
            Thao tác Nghiệp vụ Nhanh
          </h2>
          <div className="space-y-2.5">
            <Link
              href="/site-work"
              className="flex items-center justify-between rounded-lg border border-slate-200 p-3 text-sm font-medium text-slate-700 hover:border-emerald-300 hover:bg-emerald-50/50"
            >
              <span>1. Chấm công & Báo cáo công tác ngày (DSR)</span>
              <HardHat className="h-4 w-4 text-emerald-600" />
            </Link>
            <Link
              href="/warehouse"
              className="flex items-center justify-between rounded-lg border border-slate-200 p-3 text-sm font-medium text-slate-700 hover:border-emerald-300 hover:bg-emerald-50/50"
            >
              <span>2. Xuất cuộn ống / Rã Kit / Thu hồi thừa</span>
              <ArrowRight className="h-4 w-4 text-emerald-600" />
            </Link>
            <Link
              href="/qaqc"
              className="flex items-center justify-between rounded-lg border border-slate-200 p-3 text-sm font-medium text-slate-700 hover:border-emerald-300 hover:bg-emerald-50/50"
            >
              <span>3. Lập Form Thử áp / WIR / Commissioning</span>
              <ClipboardCheck className="h-4 w-4 text-emerald-600" />
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
