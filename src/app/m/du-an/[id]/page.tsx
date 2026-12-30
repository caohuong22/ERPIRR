import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowRight, HardHat, MapPin, PlusCircle } from "lucide-react";
import { StatusBadge } from "@/components/status-badge";
import { getSession } from "@/lib/auth";
import { formatCompactVnd, formatNumber, formatVnd } from "@/lib/format";
import { PROJECT_ROLE_LABELS } from "@/lib/project-roles";
import { getMobileProjectDetail } from "@/lib/queries/erp-queries";
import { canAccessProject } from "@/lib/project-access";

export const dynamic = "force-dynamic";

function formatDateVN(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(d);
}

const VO_REASON_LABELS: Record<string, string> = {
  CLIENT_CHANGE: "Chủ đầu tư thay đổi",
  SITE_CONDITION: "Điều kiện hiện trường",
  TECH_ADJUSTMENT: "Điều chỉnh kỹ thuật",
};

export default async function MobileProjectDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getSession();
  const { id } = await params;
  if (!session) redirect(`/login?next=/m/du-an/${id}`);
  if (!(await canAccessProject(session.user, id))) notFound();

  const data = await getMobileProjectDetail(id);
  if (!data || !data.drawer) notFound();

  const { project, finance, avgProgressPct, drawer } = data;
  const overRows = drawer.boq.rows.filter((r) => r.remainingBaseQty < -0.0001).length;

  return (
    <div className="space-y-4">
      <Link href="/m/du-an" className="inline-block text-xs font-semibold text-emerald-700">
        ← Danh sách dự án
      </Link>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-[11px] font-bold text-emerald-700">{project.code}</span>
          <StatusBadge value={project.segment} />
          <StatusBadge value={project.status} />
        </div>
        <h1 className="mt-1.5 text-lg font-bold text-slate-900">{project.name}</h1>
        <p className="mt-0.5 text-xs text-slate-500">Chủ đầu tư: {project.customerName}</p>
        {project.address && (
          <p className="mt-1 flex items-start gap-1 text-[11px] text-slate-600">
            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
            <span>{project.address}</span>
          </p>
        )}
        {project.lat != null && project.lng != null && (
          <a
            href={`https://www.google.com/maps?q=${project.lat},${project.lng}`}
            target="_blank"
            rel="noreferrer"
            className="mt-1 inline-block text-[11px] font-semibold text-emerald-700 underline"
          >
            Mở vị trí trên Google Maps ({project.lat.toFixed(5)}, {project.lng.toFixed(5)})
          </a>
        )}
        <div className="mt-3 flex items-center gap-2">
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full rounded-full bg-emerald-500"
              style={{ width: `${Math.min(100, Math.max(0, avgProgressPct))}%` }}
            />
          </div>
          <span className="text-xs font-semibold tabular-nums text-slate-600">
            Tiến độ {avgProgressPct}%
          </span>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-2">
        <Link
          href={`/m/ghi-nhat?projectId=${project.id}`}
          className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2.5 text-xs font-semibold text-white shadow-xs active:bg-emerald-700"
        >
          <HardHat className="h-4 w-4" /> Ghi nhật ký &amp; chấm công
        </Link>
        <Link
          href={`/m/chi-phi?projectId=${project.id}`}
          className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2.5 text-xs font-semibold text-white shadow-xs active:bg-slate-800"
        >
          <PlusCircle className="h-4 w-4" /> Khai báo chi phí
        </Link>
      </section>

      <section>
        <h2 className="mb-2 text-sm font-bold text-slate-900">Tài chính tổng hợp</h2>
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <p className="text-[10px] text-slate-500">Giá trị HĐ (rollup)</p>
            <p className="mt-0.5 text-sm font-bold text-slate-900">{formatCompactVnd(finance.contractRevenue)}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <p className="text-[10px] text-slate-500">Chi phí thực</p>
            <p className="mt-0.5 text-sm font-bold text-slate-900">{formatCompactVnd(finance.totalActualCost)}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <p className="text-[10px] text-slate-500">Lãi gộp</p>
            <p className={`mt-0.5 text-sm font-bold ${finance.grossProfit >= 0 ? "text-emerald-700" : "text-rose-600"}`}>
              {formatCompactVnd(finance.grossProfit)} ({finance.grossMarginPct}%)
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <p className="text-[10px] text-slate-500">Dòng tiền ròng</p>
            <p className={`mt-0.5 text-sm font-bold ${finance.netCashflow >= 0 ? "text-emerald-700" : "text-rose-600"}`}>
              {formatCompactVnd(finance.netCashflow)}
            </p>
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">Đối soát định mức BOQ</h2>
          {drawer.boq.hasBoq ? (
            <span className="text-[10px] font-medium text-slate-500">BOQ v{drawer.boq.boqVersionNo}</span>
          ) : null}
        </div>
        {!drawer.boq.hasBoq ? (
          <p className="mt-2 text-xs text-slate-500">Dự án chưa có BOQ.</p>
        ) : (
          <>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {drawer.boq.rows.length} vật tư · {overRows > 0 ? `${overRows} vượt định mức` : "trong định mức"}
            </p>
            <ul className="mt-2 space-y-1.5">
              {drawer.boq.rows.slice(0, 12).map((row) => {
                const over = row.remainingBaseQty < -0.0001;
                return (
                  <li key={row.itemId} className="rounded-lg border border-slate-100 bg-slate-50/60 px-2.5 py-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-800">{row.name}</p>
                        <p className="font-mono text-[10px] text-slate-500">{row.sku}</p>
                      </div>
                      <span className={`shrink-0 font-bold tabular-nums ${over ? "text-rose-600" : "text-emerald-700"}`}>
                        còn {formatNumber(row.remainingBaseQty)} {row.baseUom}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[10px] text-slate-500">
                      Định mức {formatNumber(row.allowedBaseQty)} · Đã xuất {formatNumber(row.issuedBaseQty)} · Thu hồi{" "}
                      {formatNumber(row.returnedBaseQty)}
                    </p>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
        <h2 className="text-sm font-bold text-slate-900">Ví tạm ứng &amp; phiếu chi</h2>
        <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-lg bg-slate-50 p-2.5">
            <p className="text-[10px] text-slate-500">Đã giải ngân</p>
            <p className="font-bold text-slate-900">{formatCompactVnd(drawer.walletSummary.totalAdvanced)}</p>
          </div>
          <div className="rounded-lg bg-slate-50 p-2.5">
            <p className="text-[10px] text-slate-500">Đã duyệt chi</p>
            <p className="font-bold text-slate-900">{formatCompactVnd(drawer.walletSummary.totalSpent)}</p>
          </div>
        </div>
        <p className="mt-2 text-[11px] text-slate-500">
          Chờ duyệt: {drawer.walletSummary.pendingAdvanceCount} tạm ứng · {drawer.walletSummary.pendingClaimCount} phiếu chi
        </p>
        {drawer.expenseClaims.length > 0 ? (
          <ul className="mt-2 space-y-1.5">
            {drawer.expenseClaims.slice(0, 4).map((c) => (
              <li key={c.id} className="flex items-start justify-between gap-2 rounded-lg border border-slate-100 px-2.5 py-2 text-xs">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-800">
                    {c.claimNo} · {c.categoryName}
                  </p>
                  <p className="truncate text-[10px] text-slate-500">
                    {c.engineerName} · {formatDateVN(c.expenseDate)}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-bold text-slate-900">{formatCompactVnd(c.amount)}</p>
                  <StatusBadge value={c.status} />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-[11px] text-slate-400">Chưa có phiếu chi nào.</p>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
        <h2 className="text-sm font-bold text-slate-900">Nhật ký thi công gần nhất</h2>
        {drawer.dailyReports.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">Chưa có báo cáo DSR.</p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {drawer.dailyReports.slice(0, 4).map((r) => (
              <li key={r.id} className="rounded-lg border border-slate-100 px-2.5 py-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-800">
                    {r.reportNo} · {formatDateVN(r.reportDate)}
                  </span>
                  <span className="text-[10px] text-slate-500">{r.workerCount} thợ</span>
                </div>
                <p className="mt-0.5 text-slate-700">
                  {r.workTitle} — {formatNumber(r.qtyDoneToday)} {r.uom}
                </p>
                {r.issues && <p className="mt-0.5 text-[10px] text-amber-700">Vướng mắc: {r.issues}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>

      {drawer.variationOrders.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <h2 className="text-sm font-bold text-slate-900">Phát sinh VO ({drawer.variationOrders.length})</h2>
          <ul className="mt-2 space-y-1.5">
            {drawer.variationOrders.slice(0, 4).map((v) => (
              <li key={v.id} className="rounded-lg border border-slate-100 px-2.5 py-2 text-xs">
                <p className="font-semibold text-slate-800">
                  {v.voNo} · {VO_REASON_LABELS[v.reason] ?? v.reason}
                </p>
                <p className="mt-0.5 text-slate-600">{v.description}</p>
                <p className="mt-0.5 text-[10px] text-slate-500">
                  Bán {formatCompactVnd(v.sellDelta)} · Chi phí {formatCompactVnd(v.costDelta)}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
        <h2 className="text-sm font-bold text-slate-900">Thành viên dự án ({drawer.members.length})</h2>
        {drawer.members.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">Chưa có phân công thành viên.</p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {drawer.members.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 px-2.5 py-1.5 text-xs">
                <span className="font-medium text-slate-800">{m.userName}</span>
                <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] text-slate-600">
                  {PROJECT_ROLE_LABELS[m.roleInProject] ?? m.roleInProject}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3 text-xs">
        <span className="text-slate-500">
          Diện tích {formatNumber(project.totalAreaM2)} m² · PM {project.pmName ?? "—"}
        </span>
        <Link href="/m/vi" className="inline-flex items-center gap-1 font-semibold text-emerald-700">
          Ví của tôi <ArrowRight className="h-3 w-3" />
        </Link>
      </div>
      <p className="text-center text-[10px] text-slate-400">
        Giá trị HĐ chính xác: {formatVnd(finance.contractRevenue)}
      </p>
    </div>
  );
}
