"use client";

import { type FormEvent, useEffect, useMemo, useState } from "react";
import { FileText, PlusCircle } from "lucide-react";
import { createExpenseClaimAction } from "@/app/wallet-actions";
import { formatVnd } from "@/lib/format";
import { enqueueOutbox, newClientId, registerOutboxBackgroundSync } from "@/lib/offline-queue";
import { normalizeText } from "@/lib/text";
import { uploadReceiptFile } from "@/lib/upload-client";
import { getGpsOnce, watermarkImageFile } from "@/lib/watermark";

interface MobileExpenseFormProps {
  projects: { id: string; code: string; name: string }[];
  categories: { id: string; code: string; name: string; defaultLimit: number; keywords: string | null }[];
  templates: { id: string; name: string; categoryId: string | null; keywords: string | null; defaultAmount: number }[];
  defaultProjectId?: string;
}

function todayLocalISO(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function MobileExpenseForm({
  projects,
  categories,
  templates,
  defaultProjectId,
}: MobileExpenseFormProps) {
  const initialProject =
    defaultProjectId && projects.some((p) => p.id === defaultProjectId)
      ? defaultProjectId
      : projects[0]?.id ?? "";
  const [projectId, setProjectId] = useState(initialProject);
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? "");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [expenseDate, setExpenseDate] = useState("");
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [watermark, setWatermark] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    setExpenseDate(todayLocalISO());
  }, []);

  const selectedCategory = categories.find((c) => c.id === categoryId);
  const amountNum = Number(amount) || 0;
  const overLimit =
    selectedCategory && selectedCategory.defaultLimit > 0 && amountNum > selectedCategory.defaultLimit;

  const suggestions = useMemo(() => {
    const q = normalizeText(description);
    if (q.length < 2) return [];
    return templates
      .filter((t) => {
        const nameN = normalizeText(t.name);
        const kwN = normalizeText(t.keywords ?? "");
        return nameN.includes(q) || (kwN.length > 0 && kwN.includes(q));
      })
      .sort((a, b) => {
        const aStarts = normalizeText(a.name).startsWith(q) ? 0 : 1;
        const bStarts = normalizeText(b.name).startsWith(q) ? 0 : 1;
        return aStarts - bStarts || a.name.localeCompare(b.name, "vi");
      })
      .slice(0, 6);
  }, [description, templates]);

  function applySuggestion(tpl: (typeof templates)[number]) {
    setDescription(tpl.name);
    if (tpl.categoryId && categories.some((c) => c.id === tpl.categoryId)) {
      setCategoryId(tpl.categoryId);
    }
    if (tpl.defaultAmount > 0) setAmount(String(tpl.defaultAmount));
    setShowSuggestions(false);
  }

  function resetForm() {
    setDescription("");
    setAmount("");
    setFile(null);
    setFileInputKey((k) => k + 1);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    if (!projectId) return setError("Chọn công trình");
    if (!categoryId) return setError("Chọn hạng mục chi");
    if (description.trim().length < 2) return setError("Nhập nội dung chi tối thiểu 2 ký tự");
    if (!(amountNum > 0)) return setError("Số tiền phải lớn hơn 0");

    setPending(true);
    try {
      const clientKey = newClientId();
      const payload: Record<string, string> = {
        projectId,
        categoryId,
        amount: String(amountNum),
        description: description.trim(),
        expenseDate: expenseDate || todayLocalISO(),
      };

      let fileToUpload: File | null = file;
      if (file && watermark && file.type.startsWith("image/")) {
        const gps = await getGpsOnce(2500);
        const lines = [
          `ERPIRR · ${new Date().toLocaleString("vi-VN")}`,
          gps
            ? `GPS: ${gps.lat.toFixed(5)}, ${gps.lng.toFixed(5)}`
            : "GPS: không có tín hiệu",
        ];
        fileToUpload = await watermarkImageFile(file, lines);
      }

      const queueOffline = async () => {
        await enqueueOutbox({
          id: clientKey,
          kind: "CLAIM",
          payload,
          file: fileToUpload,
          fileName: fileToUpload?.name ?? null,
          fileType: fileToUpload?.type ?? null,
          originalFile: fileToUpload !== file ? file : null,
          originalFileName: file?.name ?? null,
          originalFileType: file?.type ?? null,
        });
        registerOutboxBackgroundSync();
        setSuccess("Đang ngoại tuyến — phiếu chi đã lưu vào hàng đợi và sẽ tự gửi khi có mạng (giữ cả ảnh gốc).");
        resetForm();
      };

      if (typeof navigator !== "undefined" && !navigator.onLine) {
        await queueOffline();
        return;
      }

      let receiptPath: string | null = null;
      if (fileToUpload) {
        const uploaded = await uploadReceiptFile(fileToUpload);
        if (!uploaded.ok) {
          if (uploaded.networkError) {
            await queueOffline();
            return;
          }
          setError(uploaded.error);
          return;
        }
        receiptPath = uploaded.path;
      }

      const fd = new FormData();
      for (const [key, value] of Object.entries(payload)) fd.set(key, value);
      fd.set("idempotencyKey", clientKey);
      if (receiptPath) fd.set("receiptPath", receiptPath);

      try {
        const res = await createExpenseClaimAction(fd);
        if (!res.ok) {
          setError(res.error ?? "Không gửi được phiếu chi");
          return;
        }
        setSuccess("Đã gửi phiếu chi — chờ Giám đốc/Kế toán duyệt.");
        resetForm();
      } catch {
        await queueOffline();
      }
    } finally {
      setPending(false);
    }
  }

  if (projects.length === 0 || categories.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-slate-200 bg-white p-4 text-xs text-slate-500">
        Chưa có dự án hoặc hạng mục chi khả dụng. Liên hệ Giám đốc/Kế toán cấu hình thư viện mục chi.
      </p>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      {error && (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">{error}</p>
      )}
      {success && (
        <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
          {success}
        </p>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">Công trình *</label>
          <select
            value={projectId}
            onChange={(event) => setProjectId(event.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} — {p.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700">Hạng mục chi (Quick Chips) *</label>
          <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryId(cat.id)}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-semibold ${
                  cat.id === categoryId
                    ? "border-emerald-600 bg-emerald-600 text-white"
                    : "border-slate-200 bg-slate-50 text-slate-600"
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        </div>

        <div className="relative">
          <label className="mb-1 block text-xs font-semibold text-slate-700">Nội dung chi *</label>
          <textarea
            value={description}
            onChange={(event) => {
              setDescription(event.target.value);
              setShowSuggestions(true);
            }}
            onFocus={() => setShowSuggestions(true)}
            rows={2}
            placeholder="Gõ không dấu để được gợi ý từ thư viện nội dung chi..."
            className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
          />
          {showSuggestions && suggestions.length > 0 && (
            <ul className="mt-1 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
              {suggestions.map((tpl) => (
                <li key={tpl.id}>
                  <button
                    type="button"
                    onClick={() => applySuggestion(tpl)}
                    className="flex w-full items-center justify-between gap-2 border-b border-slate-100 px-3 py-2 text-left text-xs last:border-b-0 hover:bg-emerald-50"
                  >
                    <span className="font-medium text-slate-800">{tpl.name}</span>
                    {tpl.defaultAmount > 0 && (
                      <span className="shrink-0 text-[10px] font-semibold text-emerald-700">
                        {formatVnd(tpl.defaultAmount)}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Số tiền (VNĐ) *</label>
            <input
              type="number"
              inputMode="numeric"
              min="1"
              step="1"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              placeholder="300000"
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-semibold"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Ngày chi</label>
            <input
              type="date"
              value={expenseDate}
              onChange={(event) => setExpenseDate(event.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
            />
          </div>
        </div>

        {overLimit && selectedCategory && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
            ⚠ Số tiền vượt định mức tham khảo của mục “{selectedCategory.name}” (
            {formatVnd(selectedCategory.defaultLimit)}). Vẫn có thể gửi để Kế toán kiểm tra.
          </p>
        )}

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">Chứng từ (chụp ảnh / PDF)</label>
          <label
            htmlFor="mobile-receipt-input"
            className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-xs text-slate-600"
          >
            <span className="inline-flex items-center gap-1.5">
              <FileText className="h-4 w-4 text-emerald-600" />
              {file ? `${file.name} (${Math.round(file.size / 1024)} KB)` : "Chụp ảnh hóa đơn / chọn ảnh hoặc PDF"}
            </span>
            {file && (
              <button
                type="button"
                onClick={(event) => {
                  event.preventDefault();
                  setFile(null);
                  setFileInputKey((k) => k + 1);
                }}
                className="text-[11px] font-semibold text-rose-600"
              >
                Bỏ chọn
              </button>
            )}
          </label>
          <input
            key={fileInputKey}
            id="mobile-receipt-input"
            type="file"
            accept="image/*,application/pdf"
            capture="environment"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            className="sr-only"
          />
          {file && file.type.startsWith("image/") && (
            <label className="mt-1.5 flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-600">
              <input
                type="checkbox"
                checked={watermark}
                onChange={(event) => setWatermark(event.target.checked)}
                className="h-3.5 w-3.5 accent-emerald-600"
              />
              Đóng dấu thời gian &amp; GPS lên ảnh (khuyến nghị)
            </label>
          )}
          <p className="mt-1 text-[10px] text-slate-400">
            Ảnh được nén &amp; đóng dấu trên điện thoại rồi tải trực tiếp qua presigned URL R2 (hoặc Route Handler local khi chưa cấu hình R2). Mất mạng: phiếu được xếp hàng ngoại tuyến tự gửi lại.
          </p>
        </div>
      </div>

      <button
        type="submit"
        disabled={pending}
        className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-60"
      >
        <PlusCircle className="h-4 w-4" />
        {pending ? "Đang gửi phiếu chi..." : "Gửi phiếu khai báo chi"}
      </button>
    </form>
  );
}
