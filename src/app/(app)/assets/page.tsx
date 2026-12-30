import { redirect } from "next/navigation";
import { AssetsGrid } from "@/components/erp-data-grids";
import { EditModalButton } from "@/components/edit-modal";
import {
  createFixedAssetAction,
  postDepreciationAction,
} from "@/app/asset-actions";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatVnd } from "@/lib/format";

export const dynamic = "force-dynamic";

const CATEGORY_LABELS: Record<string, string> = {
  MACHINERY: "Máy móc / Ca máy",
  VEHICLE: "Phương tiện",
  TOOL: "Dụng cụ / Thiết bị thi công",
  IT_EQUIPMENT: "Thiết bị IT",
  OTHER: "Khác",
};

function currentPeriod() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export default async function AssetsPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/assets");
  if (!["DIRECTOR", "ACCOUNTING"].includes(session.user.role)) redirect("/");

  const [assets, projects, recentDeps] = await Promise.all([
    prisma.fixedAsset.findMany({
      include: { project: { select: { code: true, name: true } }, depreciations: { orderBy: { period: "desc" } } },
      orderBy: { assetCode: "asc" },
    }),
    prisma.project.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true, name: true } }),
    prisma.assetDepreciation.findMany({
      include: { asset: { select: { assetCode: true, name: true, project: { select: { code: true } } } } },
      orderBy: [{ period: "desc" }, { createdAt: "desc" }],
      take: 40,
    }),
  ]);

  const rows = assets.map((a) => {
    const accumulated = a.depreciations.reduce((s, d) => s + d.amount, 0);
    const depreciable = Math.max(0, a.purchaseCost - a.salvageValue);
    const monthly = Math.round((depreciable / a.usefulLifeMonths) * 100) / 100;
    return {
      ...a,
      accumulated,
      bookValue: a.purchaseCost - accumulated,
      monthly,
      remainingMonths: monthly > 0 ? Math.max(0, Math.round((depreciable - accumulated) / monthly)) : 0,
    };
  });

  const activeRows = rows.filter((r) => r.status === "ACTIVE");
  const totalCost = activeRows.reduce((s, r) => s + r.purchaseCost, 0);
  const totalAccumulated = rows.reduce((s, r) => s + r.accumulated, 0);
  const totalBookValue = activeRows.reduce((s, r) => s + r.bookValue, 0);
  const monthlyTotal = activeRows.reduce((s, r) => s + r.monthly, 0);
  const projectOptions = [
    { value: "", label: "Không gắn dự án (chi phí công ty)" },
    ...projects.map((p) => ({ value: p.id, label: `${p.code} — ${p.name}` })),
  ];
  const categoryOptions = Object.entries(CATEGORY_LABELS).map(([value, label]) => ({ value, label }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Tài sản cố định &amp; Khấu hao</h1>
          <p className="mt-1 text-sm text-slate-500">
            Theo dõi máy móc, ca máy, thiết bị &amp; trích khấu hao đường thẳng vào chi phí dự án (hạng mục Thuê máy / EQUIPMENT_RENTAL).
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <EditModalButton
            title="Ghi nhận tài sản cố định"
            description="Để trống mã tài sản để hệ thống tự sinh (TS-...)."
            action={createFixedAssetAction}
            fields={[
              { name: "name", label: "Tên tài sản *", required: true, fullWidth: true },
              { name: "assetCode", label: "Mã tài sản (tùy chọn)", placeholder: "VD: TS-MAYBOM-01" },
              {
                name: "category",
                label: "Nhóm tài sản *",
                type: "select",
                options: categoryOptions,
                defaultValue: "MACHINERY",
                required: true,
              },
              { name: "serialNo", label: "Số serial / biển số" },
              { name: "purchaseDate", label: "Ngày mua *", type: "date", required: true, defaultValue: new Date().toISOString().slice(0, 10) },
              { name: "purchaseCost", label: "Nguyên giá (VNĐ) *", type: "number", min: 1, required: true },
              { name: "salvageValue", label: "Giá trị thu hồi (VNĐ)", type: "number", min: 0, defaultValue: 0 },
              { name: "usefulLifeMonths", label: "Thời gian khấu hao (tháng) *", type: "number", min: 1, max: 600, defaultValue: 60, required: true },
              { name: "projectId", label: "Gắn dự án", type: "select", options: projectOptions },
              { name: "location", label: "Vị trí / người quản lý" },
              { name: "notes", label: "Ghi chú", type: "textarea", fullWidth: true },
            ]}
            triggerLabel="+ Thêm tài sản"
            triggerClassName="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            submitLabel="Lưu tài sản"
            showIcon={false}
          />
          <EditModalButton
            title="Trích khấu hao tháng"
            description="Ghi khấu hao cho toàn bộ tài sản đang hoạt động. Tài sản gắn dự án sẽ tự tạo chi phí vào P&L dự án."
            action={postDepreciationAction}
            fields={[
              { name: "period", label: "Kỳ khấu hao (YYYY-MM) *", defaultValue: currentPeriod(), required: true, fullWidth: true, help: "Bỏ qua tài sản đã ghi kỳ này hoặc đã khấu hao hết." },
            ]}
            triggerLabel="Ghi khấu hao tháng"
            triggerClassName="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            submitLabel="Ghi khấu hao"
            showIcon={false}
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-slate-500">Nguyên giá đang dùng</p>
          <p className="mt-1 text-xl font-bold text-slate-900">{formatVnd(totalCost)}</p>
          <p className="mt-1 text-[11px] text-slate-500">{activeRows.length} / {rows.length} tài sản hoạt động</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-slate-500">Khấu hao luỹ kế</p>
          <p className="mt-1 text-xl font-bold text-amber-700">{formatVnd(totalAccumulated)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-slate-500">Giá trị còn lại</p>
          <p className="mt-1 text-xl font-bold text-emerald-700">{formatVnd(totalBookValue)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-slate-500">Khấu hao bình quân / tháng</p>
          <p className="mt-1 text-xl font-bold text-slate-900">{formatVnd(monthlyTotal)}</p>
        </div>
      </div>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-slate-900">Danh sách tài sản ({rows.length})</h2>
        <AssetsGrid
          rows={rows.map((a) => ({
            id: a.id,
            assetCode: a.assetCode,
            name: a.name,
            category: a.category,
            serialNo: a.serialNo,
            purchaseDate: a.purchaseDate.toISOString(),
            purchaseCost: a.purchaseCost,
            accumulated: a.accumulated,
            bookValue: a.bookValue,
            monthly: a.monthly,
            usefulLifeMonths: a.usefulLifeMonths,
            remainingMonths: a.remainingMonths,
            projectId: a.projectId,
            projectCode: a.project?.code ?? null,
            location: a.location,
            notes: a.notes,
            status: a.status,
            depreciationCount: a.depreciations.length,
          }))}
          projectOptions={projectOptions}
          isDirector={session.user.role === "DIRECTOR"}
        />
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-slate-900">Lịch sử khấu hao gần nhất ({recentDeps.length})</h2>
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Kỳ</th>
                <th className="px-4 py-2.5">Tài sản</th>
                <th className="px-4 py-2.5">Dự án</th>
                <th className="px-4 py-2.5 text-right">Số tiền</th>
                <th className="px-4 py-2.5">Người ghi</th>
                <th className="px-4 py-2.5">Đã vào P&L</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recentDeps.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-500">Chưa có bút toán khấu hao.</td>
                </tr>
              )}
              {recentDeps.map((d) => (
                <tr key={d.id} className="text-xs">
                  <td className="px-4 py-2.5 font-mono font-semibold text-slate-800">{d.period}</td>
                  <td className="px-4 py-2.5">
                    <span className="font-mono text-[11px] text-emerald-700">{d.asset.assetCode}</span> — {d.asset.name}
                  </td>
                  <td className="px-4 py-2.5">{d.asset.project?.code ?? "—"}</td>
                  <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{formatVnd(d.amount)}</td>
                  <td className="px-4 py-2.5">{d.createdBy}</td>
                  <td className="px-4 py-2.5">{d.expenseId ? "Có (chi phí dự án)" : "Không gắn dự án"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
