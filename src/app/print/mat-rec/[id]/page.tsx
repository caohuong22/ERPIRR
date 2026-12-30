import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatDateVi, formatNumber, formatVnd } from "@/lib/format";
import { canAccessProject } from "@/lib/project-access";

export const dynamic = "force-dynamic";

interface SnapshotRow {
  itemId: string;
  sku: string;
  name: string;
  baseUom: string;
  allowedBaseQty: number;
  issuedBaseQty: number;
  returnedBaseQty: number;
  netUsedQty: number;
  varianceQty: number;
  variancePct: number;
  allowedCost: number;
  issuedCost: number;
  returnedCost: number;
  netCost: number;
}

export default async function MatRecPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSession();
  if (!session) redirect(`/login?next=/print/mat-rec/${id}`);
  const rec = await prisma.materialReconciliation.findUnique({
    where: { id },
    include: { project: { include: { customer: { select: { name: true } } } } },
  });
  if (!rec) notFound();
  if (!(await canAccessProject(session.user, rec.projectId))) notFound();
  let rows: SnapshotRow[] = [];
  try {
    const parsed: unknown = JSON.parse(rec.snapshotJson);
    if (Array.isArray(parsed)) rows = parsed as SnapshotRow[];
  } catch {
    rows = [];
  }

  return (
    <div className="mx-auto max-w-[1000px] bg-white p-6 text-slate-900 print:p-0">
      <div className="no-print mb-5 flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
        <Link href="/warehouse" className="text-xs font-semibold text-slate-600 hover:text-slate-900">
          ← Quay lại Kho vật tư
        </Link>
        <PrintButton />
      </div>
      <header className="flex items-start justify-between border-b-2 border-slate-900 pb-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-emerald-700">ERPIRR — Material Reconciliation (MAT-REC)</p>
          <h1 className="mt-1 text-xl font-bold">BIÊN BẢN ĐỐI SOÁT VẬT TƯ CUỐI CÔNG TRÌNH</h1>
          <p className="mt-1 text-sm">Số: <strong>{rec.recNo}</strong> · Ngày {formatDateVi(rec.createdAt)}</p>
        </div>
        <div className="text-right text-xs">
          <p>Trạng thái: <strong>{rec.status}</strong></p>
          {rec.approvedBy && <p className="mt-1">Duyệt bởi: {rec.approvedBy}</p>}
        </div>
      </header>
      <section className="mt-4 rounded-lg border border-slate-300 p-3 text-sm">
        <p><span className="text-xs text-slate-500">Dự án:</span> <strong>{rec.project.code} — {rec.project.name}</strong></p>
        <p className="mt-1"><span className="text-xs text-slate-500">Chủ đầu tư:</span> {rec.project.customer.name}</p>
        {rec.notes && <p className="mt-1 text-xs text-slate-600">Ghi chú: {rec.notes}</p>}
      </section>
      <table className="mt-5 w-full border-collapse text-[11px]">
        <thead>
          <tr className="bg-slate-100 text-left">
            <th className="border border-slate-300 px-2 py-1.5">SKU / Vật tư</th>
            <th className="border border-slate-300 px-2 py-1.5 text-right">Định mức BOQ</th>
            <th className="border border-slate-300 px-2 py-1.5 text-right">Thực xuất</th>
            <th className="border border-slate-300 px-2 py-1.5 text-right">Thu hồi</th>
            <th className="border border-slate-300 px-2 py-1.5 text-right">Tiêu hao ròng</th>
            <th className="border border-slate-300 px-2 py-1.5 text-right">Chênh SL</th>
            <th className="border border-slate-300 px-2 py-1.5 text-right">Hao hụt %</th>
            <th className="border border-slate-300 px-2 py-1.5 text-right">Giá trị ròng</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.itemId}>
              <td className="border border-slate-300 px-2 py-1.5">
                <span className="font-mono font-bold text-emerald-700">{r.sku}</span> — {r.name}
              </td>
              <td className="border border-slate-300 px-2 py-1.5 text-right">{formatNumber(r.allowedBaseQty)} {r.baseUom}</td>
              <td className="border border-slate-300 px-2 py-1.5 text-right">{formatNumber(r.issuedBaseQty)}</td>
              <td className="border border-slate-300 px-2 py-1.5 text-right">{formatNumber(r.returnedBaseQty)}</td>
              <td className="border border-slate-300 px-2 py-1.5 text-right font-semibold">{formatNumber(r.netUsedQty)}</td>
              <td className="border border-slate-300 px-2 py-1.5 text-right">{r.varianceQty > 0 ? "+" : ""}{formatNumber(r.varianceQty)}</td>
              <td className={`border border-slate-300 px-2 py-1.5 text-right font-semibold ${r.variancePct > 0 ? "text-rose-600" : ""}`}>
                {r.variancePct > 0 ? "+" : ""}{r.variancePct}%
              </td>
              <td className="border border-slate-300 px-2 py-1.5 text-right">{formatVnd(r.netCost)}</td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr><td colSpan={8} className="border border-slate-300 px-2 py-4 text-center text-slate-500">Không có dữ liệu đối soát.</td></tr>
          )}
        </tbody>
        <tfoot className="bg-slate-50 font-bold">
          <tr>
            <td colSpan={7} className="border border-slate-300 px-2 py-1.5 text-right">TỔNG</td>
            <td className="border border-slate-300 px-2 py-1.5 text-right">{formatVnd(rec.totalIssuedCost - rec.totalReturnedCost)}</td>
          </tr>
        </tfoot>
      </table>
      <div className="mt-10 grid grid-cols-3 gap-6 text-center text-xs">
        <div><p className="font-semibold">THỦ KHO / KỸ SƯ</p><div className="h-20" /><p className="border-t border-slate-400 pt-1">{rec.createdBy}</p></div>
        <div><p className="font-semibold">CHỈ HUY TRƯỞNG</p><div className="h-20" /><p className="border-t border-slate-400 pt-1 text-slate-500">Chưa ký</p></div>
        <div><p className="font-semibold">GIÁM ĐỐC DUYỆT</p><div className="h-20" /><p className="border-t border-slate-400 pt-1">{rec.approvedBy ?? "Chưa duyệt"}</p></div>
      </div>
      <footer className="mt-8 border-t border-slate-200 pt-2 text-center text-[10px] text-slate-400">
        ERPIRR · Material Take-off Reconciliation · In ngày {formatDateVi(new Date())}
      </footer>
    </div>
  );
}
