import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatDateVi, formatNumber, formatVnd } from "@/lib/format";
import { canAccessProject } from "@/lib/project-access";

export const dynamic = "force-dynamic";

const WEATHER_LABELS: Record<string, string> = {
  SUNNY: "Nắng",
  CLOUDY: "Nhiều mây",
  RAIN: "Mưa",
};
const SHIFT_LABELS: Record<string, string> = {
  FULL_DAY: "Cả ngày",
  MORNING: "Ca sáng",
  AFTERNOON: "Ca chiều",
};
const STATUS_LABELS: Record<string, string> = {
  DRAFT: "Nháp",
  SUBMITTED: "Chờ duyệt",
  APPROVED: "Đã duyệt",
  REJECTED: "Từ chối",
};

export default async function DsrPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSession();
  if (!session) redirect(`/login?next=/print/dsr/${id}`);
  const dsr = await prisma.dailySiteReport.findUnique({
    where: { id },
    include: {
      project: {
        include: {
          customer: { select: { name: true } },
          province: { select: { name: true } },
          commune: { select: { name: true } },
        },
      },
      workLogs: { include: { zone: true, task: true } },
      timesheets: { include: { worker: true } },
      expenses: true,
    },
  });
  if (!dsr) notFound();
  if (!(await canAccessProject(session.user, dsr.projectId))) notFound();

  const parseList = (raw?: string | null): string[] => {
    if (!raw) return [];
    try {
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((p): p is string => typeof p === "string") : [];
    } catch {
      return [];
    }
  };
  const photosBefore = parseList(dsr.photosBeforeJson);
  const photosAfter = parseList(dsr.photosAfterJson);
  let equipmentUsage: Array<{ name: string; hours?: number; qty?: number; note?: string }> = [];
  if (dsr.equipmentUsageJson) {
    try {
      const parsed: unknown = JSON.parse(dsr.equipmentUsageJson);
      if (Array.isArray(parsed)) equipmentUsage = parsed as typeof equipmentUsage;
    } catch {
      equipmentUsage = [];
    }
  }
  const laborTotal = dsr.timesheets.reduce((s, t) => s + t.computedLaborCost, 0);
  const expenseTotal = dsr.expenses.reduce((s, e) => s + e.amount, 0);
  const address = [
    dsr.project.addressDetail ?? dsr.project.siteAddress,
    dsr.project.commune?.name,
    dsr.project.province?.name,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <div className="mx-auto max-w-[900px] bg-white p-6 text-slate-900 print:p-0">
      <div className="no-print mb-5 flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
        <Link href="/site-work" className="text-xs font-semibold text-slate-600 hover:text-slate-900">
          ← Quay lại Thi công hàng ngày
        </Link>
        <PrintButton />
      </div>

      <header className="flex items-start justify-between gap-4 border-b-2 border-slate-900 pb-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-emerald-700">ERPIRR — Nhật ký thi công hiện trường</p>
          <h1 className="mt-1 text-xl font-bold">NHẬT KÝ THI CÔNG NGÀY (DSR)</h1>
          <p className="mt-1 text-sm">Số: <strong>{dsr.reportNo}</strong> · Ngày {formatDateVi(dsr.reportDate)}</p>
        </div>
        <div className="text-right text-xs">
          <p>Trạng thái: <strong>{STATUS_LABELS[dsr.status] ?? dsr.status}</strong></p>
          <p className="mt-1">Người lập: <strong>{dsr.createdBy}</strong></p>
          {dsr.approvedBy && <p className="mt-1">Duyệt bởi: <strong>{dsr.approvedBy}</strong> {dsr.approvedAt ? `(${formatDateVi(dsr.approvedAt)})` : ""}</p>}
        </div>
      </header>

      <section className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 rounded-lg border border-slate-300 p-3 text-sm">
        <div className="col-span-2">
          <span className="text-xs text-slate-500">Dự án:</span> <strong>{dsr.project.code} — {dsr.project.name}</strong>
        </div>
        <div>
          <span className="text-xs text-slate-500">Chủ đầu tư:</span> <span className="font-medium">{dsr.project.customer.name}</span>
        </div>
        <div>
          <span className="text-xs text-slate-500">Địa điểm:</span> <span className="font-medium">{address || "—"}</span>
        </div>
        <div>
          <span className="text-xs text-slate-500">Thời tiết:</span> Sáng {WEATHER_LABELS[dsr.weatherAm] ?? dsr.weatherAm} / Chiều {WEATHER_LABELS[dsr.weatherPm] ?? dsr.weatherPm}
        </div>
        <div>
          <span className="text-xs text-slate-500">Tổng thợ:</span> <span className="font-medium">{dsr.totalWorkers}</span>
        </div>
      </section>

      <section className="mt-5">
        <h2 className="text-sm font-bold uppercase tracking-wide">1. Công tác thi công thực hiện</h2>
        <table className="mt-2 w-full border-collapse text-xs">
          <thead>
            <tr className="bg-slate-100 text-left">
              <th className="border border-slate-300 px-2.5 py-1.5">Hạng mục / Công tác</th>
              <th className="border border-slate-300 px-2.5 py-1.5">Zone</th>
              <th className="border border-slate-300 px-2.5 py-1.5 text-right">Khối lượng</th>
              <th className="border border-slate-300 px-2.5 py-1.5">Trạng thái</th>
            </tr>
          </thead>
          <tbody>
            {dsr.workLogs.map((wl) => (
              <tr key={wl.id}>
                <td className="border border-slate-300 px-2.5 py-1.5">{wl.workTitle}</td>
                <td className="border border-slate-300 px-2.5 py-1.5">{wl.zone ? `${wl.zone.zoneCode} — ${wl.zone.zoneName}` : "—"}</td>
                <td className="border border-slate-300 px-2.5 py-1.5 text-right font-medium">{formatNumber(wl.qtyDoneToday)} {wl.uom}</td>
                <td className="border border-slate-300 px-2.5 py-1.5">{wl.workStatus}</td>
              </tr>
            ))}
            {dsr.workLogs.length === 0 && (
              <tr>
                <td colSpan={4} className="border border-slate-300 px-2.5 py-3 text-center text-slate-500">Không có công tác ghi nhận.</td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      <section className="mt-5">
        <h2 className="text-sm font-bold uppercase tracking-wide">2. Nhân công &amp; chấm công ({formatVnd(laborTotal)})</h2>
        <table className="mt-2 w-full border-collapse text-xs">
          <thead>
            <tr className="bg-slate-100 text-left">
              <th className="border border-slate-300 px-2.5 py-1.5">Mã</th>
              <th className="border border-slate-300 px-2.5 py-1.5">Họ tên</th>
              <th className="border border-slate-300 px-2.5 py-1.5">Ca</th>
              <th className="border border-slate-300 px-2.5 py-1.5 text-right">Công</th>
              <th className="border border-slate-300 px-2.5 py-1.5 text-right">OT (h)</th>
              <th className="border border-slate-300 px-2.5 py-1.5 text-right">Phụ cấp</th>
              <th className="border border-slate-300 px-2.5 py-1.5 text-right">Thành tiền</th>
            </tr>
          </thead>
          <tbody>
            {dsr.timesheets.map((ts) => (
              <tr key={ts.id}>
                <td className="border border-slate-300 px-2.5 py-1.5 font-mono">{ts.worker.code}</td>
                <td className="border border-slate-300 px-2.5 py-1.5">{ts.worker.fullName}</td>
                <td className="border border-slate-300 px-2.5 py-1.5">{SHIFT_LABELS[ts.shift] ?? ts.shift}</td>
                <td className="border border-slate-300 px-2.5 py-1.5 text-right">{formatNumber(ts.workUnits)}</td>
                <td className="border border-slate-300 px-2.5 py-1.5 text-right">{formatNumber(ts.overtimeHours)}</td>
                <td className="border border-slate-300 px-2.5 py-1.5 text-right">{formatVnd(ts.siteAllowanceAmount)}</td>
                <td className="border border-slate-300 px-2.5 py-1.5 text-right font-medium">{formatVnd(ts.computedLaborCost)}</td>
              </tr>
            ))}
            {dsr.timesheets.length === 0 && (
              <tr>
                <td colSpan={7} className="border border-slate-300 px-2.5 py-3 text-center text-slate-500">Không có chấm công.</td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      {dsr.expenses.length > 0 && (
        <section className="mt-5">
          <h2 className="text-sm font-bold uppercase tracking-wide">3. Chi phí hiện trường ({formatVnd(expenseTotal)})</h2>
          <table className="mt-2 w-full border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 text-left">
                <th className="border border-slate-300 px-2.5 py-1.5">Số phiếu</th>
                <th className="border border-slate-300 px-2.5 py-1.5">Nhóm chi phí</th>
                <th className="border border-slate-300 px-2.5 py-1.5">Mô tả</th>
                <th className="border border-slate-300 px-2.5 py-1.5 text-right">Số tiền</th>
              </tr>
            </thead>
            <tbody>
              {dsr.expenses.map((e) => (
                <tr key={e.id}>
                  <td className="border border-slate-300 px-2.5 py-1.5 font-mono">{e.expenseNo}</td>
                  <td className="border border-slate-300 px-2.5 py-1.5">{e.expenseCategory}</td>
                  <td className="border border-slate-300 px-2.5 py-1.5">{e.description}</td>
                  <td className="border border-slate-300 px-2.5 py-1.5 text-right font-medium">{formatVnd(e.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {equipmentUsage.length > 0 && (
        <section className="mt-5">
          <h2 className="text-sm font-bold uppercase tracking-wide">Ca máy sử dụng</h2>
          <table className="mt-2 w-full border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 text-left">
                <th className="border border-slate-300 px-2.5 py-1.5">Thiết bị</th>
                <th className="border border-slate-300 px-2.5 py-1.5 text-right">Số giờ</th>
                <th className="border border-slate-300 px-2.5 py-1.5 text-right">SL / Ca</th>
                <th className="border border-slate-300 px-2.5 py-1.5">Ghi chú</th>
              </tr>
            </thead>
            <tbody>
              {equipmentUsage.map((eq, idx) => (
                <tr key={`${eq.name}-${idx}`}>
                  <td className="border border-slate-300 px-2.5 py-1.5">{eq.name}</td>
                  <td className="border border-slate-300 px-2.5 py-1.5 text-right">{eq.hours ?? "—"}</td>
                  <td className="border border-slate-300 px-2.5 py-1.5 text-right">{eq.qty ?? "—"}</td>
                  <td className="border border-slate-300 px-2.5 py-1.5">{eq.note ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {(photosBefore.length > 0 || photosAfter.length > 0) && (
        <section className="mt-5">
          <h2 className="text-sm font-bold uppercase tracking-wide">Ảnh hiện trường trước / sau</h2>
          <div className="mt-2 grid grid-cols-2 gap-4 text-xs">
            <div>
              <p className="font-semibold text-sky-700">Trước thi công</p>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {photosBefore.map((p, i) => (
                  <img key={p} src={`/api/files/${p}`} alt={`Trước #${i + 1}`} className="h-24 w-32 rounded border border-slate-300 object-cover" />
                ))}
              </div>
            </div>
            <div>
              <p className="font-semibold text-emerald-700">Sau thi công</p>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {photosAfter.map((p, i) => (
                  <img key={p} src={`/api/files/${p}`} alt={`Sau #${i + 1}`} className="h-24 w-32 rounded border border-slate-300 object-cover" />
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {(dsr.issuesBlockers || dsr.rejectReason) && (
        <section className="mt-5 space-y-1 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs">
          {dsr.issuesBlockers && <p><strong>Vướng mắc:</strong> {dsr.issuesBlockers}</p>}
          {dsr.rejectReason && <p className="text-rose-700"><strong>Lý do từ chối:</strong> {dsr.rejectReason}</p>}
        </section>
      )}

      <section className="mt-8 grid grid-cols-3 gap-6 text-center text-xs">
        <div>
          <p className="font-semibold">NGƯỜI LẬP</p>
          <p className="text-[11px] text-slate-500">(Ký, ghi rõ họ tên)</p>
          <div className="h-20" />
          <p className="border-t border-slate-400 pt-1 text-slate-600">{dsr.createdBy}</p>
        </div>
        <div>
          <p className="font-semibold">GIÁM SÁT / CHỈ HUY TRƯỞNG</p>
          <p className="text-[11px] text-slate-500">(Ký, ghi rõ họ tên)</p>
          <div className="h-20" />
          <p className="border-t border-slate-400 pt-1 text-slate-500">Chưa ký</p>
        </div>
        <div>
          <p className="font-semibold">CHỦ ĐẦU TƯ / TVGS</p>
          <p className="text-[11px] text-slate-500">(Ký, ghi rõ họ tên)</p>
          <div className="h-20" />
          <p className="border-t border-slate-400 pt-1 text-slate-500">Chưa ký</p>
        </div>
      </section>

      <footer className="mt-8 border-t border-slate-200 pt-2 text-center text-[10px] text-slate-400">
        ERPIRR · In từ hệ thống ngày {formatDateVi(new Date())} · {dsr.reportNo}
      </footer>
    </div>
  );
}
