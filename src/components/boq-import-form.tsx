"use client";

import { useState, useTransition } from "react";
import { Download, FileSpreadsheet } from "lucide-react";
import { importBoqExcelAction } from "@/app/boq-actions";

export function BoqImportForm({ projectId }: { projectId: string }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(formData: FormData) {
    setError(null);
    setSuccess(null);
    startTransition(async () => {
      const res = await importBoqExcelAction(formData);
      if (!res.ok) {
        setError(res.error ?? "Import BOQ thất bại");
      } else {
        setSuccess(res.summary ?? "Import BOQ thành công");
      }
    });
  }

  return (
    <div className="mb-4 rounded-xl border border-dashed border-emerald-300 bg-emerald-50/40 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
        >
          <FileSpreadsheet className="h-3.5 w-3.5" />
          <span>Import BOQ từ Excel</span>
        </button>
        <a
          href="/api/boq-template"
          className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline"
        >
          <Download className="h-3.5 w-3.5" />
          Tải file mẫu Excel
        </a>
      </div>

      {success && (
        <p className="mt-2 rounded bg-emerald-100 px-2.5 py-1.5 text-xs font-medium text-emerald-800">
          {success}
        </p>
      )}

      {open && (
        <form action={handleSubmit} className="mt-3 space-y-3">
          <input type="hidden" name="projectId" value={projectId} />
          {error && (
            <p className="rounded bg-rose-50 px-2.5 py-1.5 text-xs text-rose-700">{error}</p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600">
                Tên phiên bản BOQ (trống = tự đặt)
              </label>
              <input
                name="versionTitle"
                placeholder="VD: BOQ Final theo bản vẽ thi công"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600">
                File Excel (.xlsx) *
              </label>
              <input
                name="file"
                type="file"
                accept=".xlsx,.xls"
                required
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
            </div>
          </div>
          <p className="text-[11px] text-slate-500">
            Cột bắt buộc: <strong>Hạng mục</strong>, <strong>Mã SKU</strong>, <strong>Số lượng</strong>; tùy chọn: <strong>Hao hụt (%)</strong>, <strong>Đơn giá bán</strong>, <strong>Mã Zone</strong>.
            Mỗi lần import tạo một phiên bản BOQ mới (DRAFT). SKU phải có sẵn trong danh mục vật tư.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded border border-slate-200 bg-white px-3 py-1 text-xs"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="rounded bg-emerald-600 px-3 py-1 text-xs font-semibold text-white disabled:opacity-60"
            >
              {isPending ? "Đang đọc Excel..." : "Import vào BOQ"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
