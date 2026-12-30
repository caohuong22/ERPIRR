"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Building2, ClipboardCheck, Plus, Warehouse, X } from "lucide-react";
import {
  adjustStockAction,
  createWarehouseAction,
  deleteCatalogItemAction,
  deleteWarehouseAction,
  updateCatalogItemAction,
  updateWarehouseAction,
} from "@/app/warehouse-actions";
import { EditModalButton } from "@/components/edit-modal";
import { formatNumber, formatVnd } from "@/lib/format";

export const ITEM_CATEGORY_OPTIONS = [
  { value: "PUMP", label: "Máy bơm & Biến tần" },
  { value: "FILTER", label: "Bộ lọc" },
  { value: "VALVE", label: "Van điện từ & Van cơ" },
  { value: "CONTROLLER", label: "Bộ điều khiển & Cảm biến" },
  { value: "SPRINKLER", label: "Đầu tưới cảnh quan" },
  { value: "DRIP", label: "Tưới nhỏ giọt / Béc NN" },
  { value: "PIPE", label: "Ống HDPE / uPVC / LDPE" },
  { value: "FITTING", label: "Phụ kiện nối" },
  { value: "FERTIGATION", label: "Châm phân" },
  { value: "ELECTRICAL", label: "Điện & Tủ điều khiển" },
  { value: "LABOR", label: "Nhân công / Dịch vụ" },
];

const BASE_UOM_OPTIONS = [
  { value: "m", label: "mét (m)" },
  { value: "cái", label: "cái" },
  { value: "bộ", label: "bộ" },
  { value: "pcs", label: "pcs" },
  { value: "set", label: "set" },
  { value: "cuộn", label: "cuộn" },
  { value: "kg", label: "kg" },
];

const WAREHOUSE_TYPE_OPTIONS = [
  { value: "MAIN", label: "Kho tổng (MAIN)" },
  { value: "SITE", label: "Kho công trình (SITE)" },
];

const WAREHOUSE_TYPE_LABELS: Record<string, string> = {
  MAIN: "Kho tổng",
  SITE: "Kho công trình",
  BRANCH: "Kho chi nhánh",
};

export interface WarehouseManageRow {
  id: string;
  code: string;
  name: string;
  warehouseType: string;
  projectId: string | null;
}

export function WarehouseManager({
  warehouses,
  projects,
  canEdit,
}: {
  warehouses: WarehouseManageRow[];
  projects: Array<{ id: string; code: string; name: string }>;
  canEdit: boolean;
}) {
  const projectOptions = [
    { value: "", label: "— Không gắn dự án (kho tổng) —" },
    ...projects.map((p) => ({ value: p.id, label: `${p.code} — ${p.name}` })),
  ];

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Quản lý Kho ({warehouses.length})</h2>
          <p className="text-xs text-slate-500">
            Tạo kho công trình gắn dự án, sửa tên/loại kho hoặc xoá kho chưa phát sinh tồn.
          </p>
        </div>
        {canEdit && (
          <EditModalButton
            title="Thêm kho mới"
            description="Kho tổng dùng chung toàn công ty; kho công trình gắn với 1 dự án cụ thể."
            action={createWarehouseAction}
            fields={[
              { name: "code", label: "Mã kho *", placeholder: "VD: KHO-PRJ02", required: true },
              { name: "name", label: "Tên kho *", placeholder: "VD: Kho Công trình HTMP", required: true },
              {
                name: "warehouseType",
                label: "Loại kho *",
                type: "select",
                options: WAREHOUSE_TYPE_OPTIONS,
                defaultValue: "SITE",
                required: true,
              },
              {
                name: "projectId",
                label: "Dự án (bắt buộc với kho công trình)",
                type: "select",
                options: projectOptions,
                fullWidth: true,
              },
            ]}
            submitLabel="Tạo kho"
            triggerLabel="Thêm kho"
            triggerClassName="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            showIcon={false}
          />
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {warehouses.map((w) => {
          const project = w.projectId ? projects.find((p) => p.id === w.projectId) : null;
          return (
            <div key={w.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-mono text-[11px] font-bold text-emerald-700">{w.code}</p>
                  <p className="mt-0.5 font-semibold text-slate-900">{w.name}</p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {WAREHOUSE_TYPE_LABELS[w.warehouseType] ?? w.warehouseType}
                    {project ? ` · ${project.code}` : ""}
                  </p>
                </div>
                {canEdit && (
                  <EditModalButton
                    title={`Sửa kho ${w.code}`}
                    action={updateWarehouseAction}
                    hiddenFields={{ id: w.id }}
                    fields={[
                      { name: "name", label: "Tên kho *", defaultValue: w.name, required: true, fullWidth: true },
                      {
                        name: "warehouseType",
                        label: "Loại kho *",
                        type: "select",
                        options: WAREHOUSE_TYPE_OPTIONS,
                        defaultValue: w.warehouseType,
                        required: true,
                      },
                      {
                        name: "projectId",
                        label: "Dự án",
                        type: "select",
                        options: projectOptions,
                        defaultValue: w.projectId ?? "",
                      },
                    ]}
                    deleteAction={deleteWarehouseAction}
                    deleteConfirmText={`Xoá kho ${w.code} — ${w.name}?`}
                  />
                )}
              </div>
            </div>
          );
        })}
        {warehouses.length === 0 && (
          <p className="col-span-full rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
            Chưa có kho nào. Bấm “Thêm kho” để tạo kho tổng / kho công trình.
          </p>
        )}
      </div>
    </section>
  );
}

export interface ItemCatalogRow {
  id: string;
  sku: string;
  name: string;
  category: string;
  brand: string | null;
  baseUom: string;
  itemType: string;
  standardCost: number;
  listPrice: number;
  minStock: number;
  maxStock: number;
  packUomName: string | null;
  packFactorToBase: number | null;
}

const CATEGORY_LABELS: Record<string, string> = Object.fromEntries(
  ITEM_CATEGORY_OPTIONS.map((o) => [o.value, o.label])
);

export function ItemCatalogManager({
  items,
  canEdit,
  canDelete,
}: {
  items: ItemCatalogRow[];
  canEdit: boolean;
  canDelete: boolean;
}) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="mb-3">
        <h2 className="text-base font-semibold text-slate-900">
          Danh mục Vật tư &amp; Quy đổi đóng gói ({items.length})
        </h2>
        <p className="text-xs text-slate-500">
          Sửa giá vốn/giá bán, quy đổi Cuộn↔Mét, thông tin vật tư. Chỉ xoá được vật tư chưa phát sinh BOQ / kho / mua hàng.
        </p>
      </div>
      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table className="w-full min-w-[820px] text-left text-xs">
          <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-3 py-2">SKU</th>
              <th className="px-3 py-2">Tên vật tư</th>
              <th className="px-3 py-2">Nhóm / Hãng</th>
              <th className="px-3 py-2">ĐVT</th>
              <th className="px-3 py-2 text-right">Giá vốn</th>
              <th className="px-3 py-2 text-right">Giá bán</th>
              <th className="px-3 py-2 text-right">Min / Max tồn</th>
              <th className="px-3 py-2">Quy đổi đóng gói</th>
              {canEdit && <th className="px-3 py-2 text-right">Thao tác</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.length === 0 && (
              <tr>
                <td colSpan={canEdit ? 9 : 8} className="px-3 py-6 text-center text-slate-500">
                  Chưa có vật tư nào. Dùng nút “Thêm Vật tư Mới” phía trên.
                </td>
              </tr>
            )}
            {items.map((it) => {
              const uomOptions = BASE_UOM_OPTIONS.some((o) => o.value === it.baseUom)
                ? BASE_UOM_OPTIONS
                : [...BASE_UOM_OPTIONS, { value: it.baseUom, label: it.baseUom }];
              return (
                <tr key={it.id}>
                  <td className="whitespace-nowrap px-3 py-2 font-mono font-semibold text-emerald-700">
                    {it.sku}
                    {it.itemType !== "PRODUCT" && (
                      <span className="ml-1 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">
                        {it.itemType}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 font-medium text-slate-900">{it.name}</td>
                  <td className="px-3 py-2 text-slate-600">
                    {CATEGORY_LABELS[it.category] ?? it.category}
                    {it.brand ? ` · ${it.brand}` : ""}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-slate-600">{it.baseUom}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-slate-700">
                    {formatVnd(it.standardCost)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-slate-700">
                    {formatVnd(it.listPrice)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-slate-600">
                    {it.minStock > 0 || it.maxStock > 0
                      ? `${it.minStock > 0 ? formatNumber(it.minStock) : "—"} / ${it.maxStock > 0 ? formatNumber(it.maxStock) : "—"}`
                      : "—"}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-slate-600">
                    {it.packUomName && it.packFactorToBase
                      ? `1 ${it.packUomName} = ${formatNumber(it.packFactorToBase)} ${it.baseUom}`
                      : "—"}
                  </td>
                  {canEdit && (
                    <td className="whitespace-nowrap px-3 py-2 text-right">
                      <a
                        href={`/print/barcode/${it.id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="mr-1.5 inline-flex items-center rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                      >
                        Mã vạch
                      </a>
                      <EditModalButton
                        title={`Sửa vật tư ${it.sku}`}
                        description="Mã SKU không đổi. Quy đổi đóng gói để trống nếu không muốn thay đổi."
                        action={updateCatalogItemAction}
                        hiddenFields={{ id: it.id }}
                        fields={[
                          { name: "name", label: "Tên vật tư *", defaultValue: it.name, required: true, fullWidth: true },
                          {
                            name: "category",
                            label: "Nhóm *",
                            type: "select",
                            options: ITEM_CATEGORY_OPTIONS.some((o) => o.value === it.category)
                              ? ITEM_CATEGORY_OPTIONS
                              : [...ITEM_CATEGORY_OPTIONS, { value: it.category, label: it.category }],
                            defaultValue: it.category,
                            required: true,
                          },
                          { name: "brand", label: "Hãng", defaultValue: it.brand ?? "" },
                          {
                            name: "baseUom",
                            label: "Đơn vị gốc *",
                            type: "select",
                            options: uomOptions,
                            defaultValue: it.baseUom,
                            required: true,
                          },
                          {
                            name: "standardCost",
                            label: "Giá vốn chuẩn (VNĐ) *",
                            type: "number",
                            min: 0,
                            defaultValue: it.standardCost,
                            required: true,
                          },
                          {
                            name: "listPrice",
                            label: "Giá bán niêm yết (VNĐ) *",
                            type: "number",
                            min: 0,
                            defaultValue: it.listPrice,
                            required: true,
                          },
                          {
                            name: "minStock",
                            label: "Tồn kho tối thiểu",
                            type: "number",
                            min: 0,
                            defaultValue: it.minStock,
                            help: "Cảnh báo khi tồn kho xuống dưới mức này.",
                          },
                          {
                            name: "maxStock",
                            label: "Tồn kho tối đa",
                            type: "number",
                            min: 0,
                            defaultValue: it.maxStock,
                          },
                          {
                            name: "packUomName",
                            label: "Đơn vị đóng gói",
                            defaultValue: it.packUomName ?? "",
                            placeholder: "VD: Cuộn 200m",
                          },
                          {
                            name: "packFactorToBase",
                            label: "Hệ số quy đổi ra gốc",
                            type: "number",
                            min: 0,
                            defaultValue: it.packFactorToBase ?? "",
                            placeholder: "VD: 200",
                          },
                        ]}
                        deleteAction={canDelete ? deleteCatalogItemAction : undefined}
                        deleteConfirmText={`Xoá vật tư ${it.sku} — ${it.name}?`}
                      />
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function StockAdjustButton({
  warehouses,
  items,
  balances,
}: {
  warehouses: Array<{ id: string; code: string; name: string }>;
  items: Array<{ id: string; sku: string; name: string; baseUom: string }>;
  balances: Array<{ warehouseId: string; itemId: string; onHandBaseQty: number }>;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [warehouseId, setWarehouseId] = useState(warehouses[0]?.id ?? "");
  const [itemId, setItemId] = useState(items[0]?.id ?? "");
  const [newQty, setNewQty] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // Sau khi router.refresh() danh sách kho/vật tư có thể xuất hiện mới → luôn dùng giá trị hợp lệ
  const effectiveWarehouseId = warehouses.some((w) => w.id === warehouseId)
    ? warehouseId
    : (warehouses[0]?.id ?? "");
  const effectiveItemId = items.some((i) => i.id === itemId)
    ? itemId
    : (items[0]?.id ?? "");
  const currentBalance = balances.find(
    (b) => b.warehouseId === effectiveWarehouseId && b.itemId === effectiveItemId
  );
  const currentQty = currentBalance?.onHandBaseQty ?? 0;
  const selectedItem = items.find((i) => i.id === effectiveItemId);

  function openModal() {
    setError(null);
    setSuccess(null);
    setNewQty("");
    setNotes("");
    setOpen(true);
  }

  function handleSubmit(formData: FormData) {
    setError(null);
    setSuccess(null);
    startTransition(async () => {
      const res = await adjustStockAction(formData);
      if (!res.ok) {
        setError(res.error ?? "Không điều chỉnh được tồn kho");
        return;
      }
      setOpen(false);
      setSuccess(res.message ?? "Đã điều chỉnh tồn kho.");
      router.refresh();
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={openModal}
        className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
      >
        <ClipboardCheck className="h-4 w-4" />
        <span>Kiểm kê / Điều chỉnh tồn kho</span>
      </button>

      {success && (
        <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
          {success}
        </p>
      )}

      {open && (
        <div
          className="fixed inset-0 z-[75] flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Kiểm kê tồn kho"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !pending) setOpen(false);
          }}
        >
          <form
            action={handleSubmit}
            className="my-8 w-full max-w-lg rounded-xl bg-white p-5 shadow-xl"
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Kiểm kê / Điều chỉnh tồn kho</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Nhập tồn thực tế sau kiểm kê — hệ thống tự tạo phiếu điều chỉnh (KK) và cập nhật tồn.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Đóng"
                className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {error && (
              <p className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {error}
              </p>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Kho *</label>
                <select
                  name="warehouseId"
                  value={effectiveWarehouseId}
                  onChange={(e) => setWarehouseId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.code} — {w.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Vật tư *</label>
                <select
                  name="itemId"
                  value={effectiveItemId}
                  onChange={(e) => setItemId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {items.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.sku} — {i.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 sm:col-span-2">
                Tồn hệ thống hiện tại:{" "}
                <strong className="text-slate-900">
                  {formatNumber(currentQty)} {selectedItem?.baseUom ?? ""}
                </strong>
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Tồn thực tế ({selectedItem?.baseUom ?? "đvt gốc"}) *
                </label>
                <input
                  name="newQty"
                  type="number"
                  min={0}
                  step="any"
                  required
                  value={newQty}
                  onChange={(e) => setNewQty(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Lý do / Ghi chú
                </label>
                <textarea
                  name="notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="VD: Kiểm kê cuối tháng, hao hụt, thất thoát..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg border border-slate-200 px-3.5 py-2 text-sm"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={pending || !effectiveWarehouseId || !effectiveItemId}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {pending ? "Đang lưu..." : "Lưu điều chỉnh"}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
