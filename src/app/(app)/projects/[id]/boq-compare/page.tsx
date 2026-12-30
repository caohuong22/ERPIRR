import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ExportTableButton } from "@/components/export-table-button";
import { getSession } from "@/lib/auth";
import { diffBoqVersions } from "@/lib/boq-diff";
import { prisma } from "@/lib/db";
import { formatNumber, formatVnd } from "@/lib/format";
import { canAccessProject } from "@/lib/project-access";

export const dynamic = "force-dynamic";

const STATUS_LABELS: Record<string, { label: string; cls: string }> = {
  ADDED: { label: "Thêm mới", cls: "border-emerald-200 bg-emerald-50 text-emerald-700" },
  CHANGED: { label: "Thay đổi", cls: "border-amber-200 bg-amber-50 text-amber-700" },
  REMOVED: { label: "Bị xoá", cls: "border-rose-200 bg-rose-50 text-rose-700" },
  SAME: { label: "Giữ nguyên", cls: "border-slate-200 bg-slate-50 text-slate-500" },
};

export default async function BoqComparePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ v1?: string; v2?: string }>;
}) {
  const { id } = await params;
  const session = await getSession();
  if (!session) redirect(`/login?next=/projects/${id}/boq-compare`);
  if (!(await canAccessProject(session.user, id))) notFound();

  const [project, versions] = await Promise.all([
    prisma.project.findUnique({ where: { id }, select: { id: true, code: true, name: true } }),
    prisma.boqVersion.findMany({
      where: { projectId: id },
      include: { lines: { include: { item: { select: { sku: true, name: true } } } } },
      orderBy: { versionNo: "desc" },
    }),
  ]);
  if (!project) notFound();

  const sp = await searchParams;
  const v2 = versions.find((v) => v.id === sp.v2) ?? versions[0] ?? null;
  const v1 =
    versions.find((v) => v.id === sp.v1 && v.id !== v2?.id) ??
    versions.find((v) => v.id !== v2?.id) ??
    v2;

  if (!v1 || !v2) {
    return (
      <div className="space-y-4">
        <Link href={`/projects/${id}`} className="text-xs font-semibold text-emerald-700 hover:underline">
          ← Quay lại Dự án {project.code}
        </Link>
        <p className="rounded-xl border border-dashed border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Dự án chưa có phiên bản BOQ nào để so sánh.
        </p>
      </div>
    );
  }

  const diff = diffBoqVersions(
    v1.lines.map((l) => ({
      itemId: l.itemId,
      sku: l.item.sku,
      name: l.descriptionOverride ?? l.item.name,
      qty: l.qty,
      uom: l.uom,
      unitCost: l.unitCost,
      unitSellPrice: l.unitSellPrice,
      lineCost: l.lineCost,
      lineTotal: l.lineTotal,
    })),
    v2.lines.map((l) => ({
      itemId: l.itemId,
      sku: l.item.sku,
      name: l.descriptionOverride ?? l.item.name,
      qty: l.qty,
      uom: l.uom,
      unitCost: l.unitCost,
      unitSellPrice: l.unitSellPrice,
      lineCost: l.lineCost,
      lineTotal: l.lineTotal,
    }))
  );

  const versionLabel = (v: typeof v1) =>
    `v${v.versionNo} — ${v.title} (${v.status})`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href={`/projects/${id}`} className="text-xs font-semibold text-emerald-700 hover:underline">
            ← Quay lại Dự án {project.code}
          </Link>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            So sánh phiên bản BOQ — {project.code} {project.name}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Đối chiếu khối lượng, đơn giá bán và giá vốn giữa các phiên bản (gộp theo SKU, bao gồm cả dòng rã Kit &amp; hao hụt).
          </p>
        </div>
        <ExportTableButton
          fileName={`ERPIRR-BOQ-Diff-${project.code}`}
          sheetName="BOQDiff"
          headers={[
            "SKU", "Vật tư", "Thay đổi", "SL trước", "SL sau", "SL chênh",
            "Đơn giá trước", "Đơn giá sau", "Thành tiền trước", "Thành tiền sau", "Chênh tiền bán", "Chênh giá vốn",
          ]}
          rows={diff.rows.map((r) => [
            r.sku,
            r.name,
            STATUS_LABELS[r.status]?.label ?? r.status,
            r.beforeQty,
            r.afterQty,
            r.qtyDelta,
            Math.round(r.beforeUnitSell),
            Math.round(r.afterUnitSell),
            Math.round(r.beforeTotalSell),
            Math.round(r.afterTotalSell),
            r.sellDelta,
            r.costDelta,
          ])}
        />
      </div>

      <form method="get" className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs shadow-xs">
        <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-600">
          Phiên bản gốc (trước)
          <select name="v1" defaultValue={v1.id} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs">
            {versions.map((v) => (
              <option key={v.id} value={v.id} disabled={v.id === v2.id}>
                {versionLabel(v)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-600">
          Phiên bản so sánh (sau)
          <select name="v2" defaultValue={v2.id} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs">
            {versions.map((v) => (
              <option key={v.id} value={v.id} disabled={v.id === v1.id}>
                {versionLabel(v)}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700">
          So sánh
        </button>
      </form>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-slate-500">Tổng bán {v1.versionNo} → {v2.versionNo}</p>
          <p className="mt-1 text-lg font-bold text-slate-900">
            {formatVnd(diff.totalBeforeSell)} → {formatVnd(diff.totalAfterSell)}
          </p>
          <p className={`mt-1 text-xs font-semibold ${diff.sellDelta >= 0 ? "text-emerald-700" : "text-rose-600"}`}>
            Chênh {diff.sellDelta >= 0 ? "+" : ""}{formatVnd(diff.sellDelta)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-slate-500">Chênh giá vốn dự toán</p>
          <p className={`mt-1 text-xl font-bold ${diff.costDelta >= 0 ? "text-rose-600" : "text-emerald-700"}`}>
            {diff.costDelta >= 0 ? "+" : ""}{formatVnd(diff.costDelta)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">{formatVnd(diff.totalBeforeCost)} → {formatVnd(diff.totalAfterCost)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-slate-500">Số SKU thay đổi</p>
          <p className="mt-1 text-2xl font-bold text-amber-700">{diff.changedCount} / {diff.rows.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-slate-500">Chênh lợi nhuận gộp ước tính</p>
          <p className={`mt-1 text-xl font-bold ${diff.sellDelta - diff.costDelta >= 0 ? "text-emerald-700" : "text-rose-600"}`}>
            {diff.sellDelta - diff.costDelta >= 0 ? "+" : ""}{formatVnd(diff.sellDelta - diff.costDelta)}
          </p>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full min-w-[1100px] text-left text-xs">
          <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-3 py-2.5">SKU / Vật tư</th>
              <th className="px-3 py-2.5">Thay đổi</th>
              <th className="px-3 py-2.5 text-right">SL trước</th>
              <th className="px-3 py-2.5 text-right">SL sau</th>
              <th className="px-3 py-2.5 text-right">SL chênh</th>
              <th className="px-3 py-2.5 text-right">Đơn giá trước</th>
              <th className="px-3 py-2.5 text-right">Đơn giá sau</th>
              <th className="px-3 py-2.5 text-right">Thành tiền trước</th>
              <th className="px-3 py-2.5 text-right">Thành tiền sau</th>
              <th className="px-3 py-2.5 text-right">Chênh bán</th>
              <th className="px-3 py-2.5 text-right">Chênh vốn</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {diff.rows.map((r) => {
              const badge = STATUS_LABELS[r.status];
              return (
                <tr key={r.key} className={r.status === "SAME" ? "text-slate-500" : "text-slate-800"}>
                  <td className="px-3 py-2">
                    <span className="font-mono font-bold text-emerald-700">{r.sku}</span>
                    <p className="text-[11px] text-slate-600">{r.name}</p>
                  </td>
                  <td className="px-3 py-2">
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.cls}`}>{badge.label}</span>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatNumber(r.beforeQty)} {r.uom}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatNumber(r.afterQty)} {r.uom}</td>
                  <td className={`px-3 py-2 text-right tabular-nums font-semibold ${r.qtyDelta > 0 ? "text-emerald-700" : r.qtyDelta < 0 ? "text-rose-600" : "text-slate-400"}`}>
                    {r.qtyDelta > 0 ? "+" : ""}{formatNumber(r.qtyDelta)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatVnd(r.beforeUnitSell)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatVnd(r.afterUnitSell)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatVnd(r.beforeTotalSell)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatVnd(r.afterTotalSell)}</td>
                  <td className={`px-3 py-2 text-right tabular-nums font-semibold ${r.sellDelta > 0 ? "text-emerald-700" : r.sellDelta < 0 ? "text-rose-600" : "text-slate-400"}`}>
                    {r.sellDelta > 0 ? "+" : ""}{formatVnd(r.sellDelta)}
                  </td>
                  <td className={`px-3 py-2 text-right tabular-nums ${r.costDelta > 0 ? "text-rose-600" : r.costDelta < 0 ? "text-emerald-700" : "text-slate-400"}`}>
                    {r.costDelta > 0 ? "+" : ""}{formatVnd(r.costDelta)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
