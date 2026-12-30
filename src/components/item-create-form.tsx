"use client";

import { useState, useTransition } from "react";
import { Plus } from "lucide-react";
import { createCatalogItemAction } from "@/app/workforce-actions";

export function ItemCreateForm() {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(formData: FormData) {
    setError(null);
    startTransition(async () => {
      const res = await createCatalogItemAction(formData);
      if (!res.ok) setError(res.error ?? "Không thể thêm vật tư");
      else setOpen(false);
    });
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
      >
        <Plus className="h-4 w-4" />
        <span>Thêm Vật tư Mới (Có Quy đổi Cuộn/Mét)</span>
      </button>

      {open && (
        <form
          action={handleSubmit}
          className="mt-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
        >
          <h3 className="mb-3 text-sm font-semibold text-slate-900">
            Khai báo Vật tư / Thiết bị Tưới Mới
          </h3>
          {error && (
            <p className="mb-3 rounded bg-rose-50 px-3 py-1.5 text-xs text-rose-700">
              {error}
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Mã SKU *
              </label>
              <input
                name="sku"
                required
                placeholder="VD: PIPE-HDPE-50"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Tên vật tư *
              </label>
              <input
                name="name"
                required
                placeholder="VD: Ống HDPE Ø50 PN10"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Nhóm *
              </label>
              <select
                name="category"
                defaultValue="PIPE"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="PUMP">Máy bơm & Biến tần</option>
                <option value="FILTER">Bộ lọc</option>
                <option value="VALVE">Van điện từ & Van cơ</option>
                <option value="CONTROLLER">Bộ điều khiển & Cảm biến</option>
                <option value="SPRINKLER">Đầu tưới cảnh quan</option>
                <option value="DRIP">Tưới nhỏ giọt / Béc NN</option>
                <option value="PIPE">Ống HDPE / uPVC / LDPE</option>
                <option value="FITTING">Phụ kiện nối</option>
                <option value="FERTIGATION">Châm phân</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Hãng
              </label>
              <input
                name="brand"
                placeholder="Rain Bird / Hunter / Tiền Phong"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Đơn vị gốc *
              </label>
              <select
                name="baseUom"
                defaultValue="m"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="m">mét (m)</option>
                <option value="cái">cái</option>
                <option value="bộ">bộ</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Giá vốn chuẩn (VNĐ)
              </label>
              <input
                name="standardCost"
                type="number"
                defaultValue="35000"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Giá bán niêm yết (VNĐ)
              </label>
              <input
                name="listPrice"
                type="number"
                defaultValue="48000"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Đơn vị đóng gói (nếu là Cuộn/Cây)
              </label>
              <input
                name="packUomName"
                placeholder="VD: Cuộn 100m"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Hệ số quy đổi ra gốc
              </label>
              <input
                name="packFactorToBase"
                type="number"
                placeholder="VD: 100"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Tồn đầu kỳ (Đơn vị gốc)
              </label>
              <input
                name="initialStockQty"
                type="number"
                defaultValue="0"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded border border-slate-200 px-3 py-1.5 text-xs"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="rounded bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white"
            >
              {isPending ? "Đang lưu..." : "Lưu Vật tư vào Kho"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
