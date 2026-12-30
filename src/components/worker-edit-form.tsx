"use client";

import { useState, useTransition } from "react";
import { Pencil, X } from "lucide-react";
import { updateWorkerAction } from "@/app/workforce-actions";

export interface WorkerEditData {
  id: string;
  code: string;
  fullName: string;
  workerType: string;
  skillLevel: string;
  phone: string | null;
  monthlyBaseSalary: number;
  dailyWageRate: number;
  defaultSiteAllowance: number;
  contractNo?: string | null;
  contractType?: string;
  contractStartDate?: string | null;
  contractEndDate?: string | null;
  insuranceSalary?: number;
  dependentCount?: number;
}

export function WorkerEditForm({
  worker,
  size = "sm",
  label = "Sửa nhân công",
}: {
  worker: WorkerEditData;
  size?: "sm" | "md";
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [workerType, setWorkerType] = useState<"INTERNAL_TECH" | "DAILY_CASUAL">(
    worker.workerType === "DAILY_CASUAL" ? "DAILY_CASUAL" : "INTERNAL_TECH"
  );

  function openModal() {
    setWorkerType(worker.workerType === "DAILY_CASUAL" ? "DAILY_CASUAL" : "INTERNAL_TECH");
    setError(null);
    setOpen(true);
  }

  function closeModal() {
    setOpen(false);
    setError(null);
  }

  function handleSubmit(formData: FormData) {
    setError(null);
    startTransition(async () => {
      const res = await updateWorkerAction(formData);
      if (!res.ok) {
        setError(res.error ?? "Không thể cập nhật nhân công");
        return;
      }
      setOpen(false);
    });
  }

  const triggerClass =
    size === "sm"
      ? "inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
      : "inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50";

  return (
    <>
      <button type="button" onClick={openModal} className={triggerClass}>
        <Pencil className={size === "sm" ? "h-3 w-3" : "h-4 w-4"} />
        <span>{label}</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Sửa thông tin nhân công"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeModal();
          }}
        >
          <form
            key={worker.id}
            action={handleSubmit}
            className="my-6 w-full max-w-xl rounded-xl bg-white p-5 shadow-xl"
          >
            <input type="hidden" name="id" value={worker.id} />
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Sửa thông tin nhân công</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Mã nhân công <span className="font-mono font-semibold text-emerald-700">{worker.code}</span> (không đổi)
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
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
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Họ và tên *
                </label>
                <input
                  name="fullName"
                  required
                  minLength={2}
                  defaultValue={worker.fullName}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Nhóm nhân công *
                </label>
                <select
                  name="workerType"
                  value={workerType}
                  onChange={(e) => setWorkerType(e.target.value as "INTERNAL_TECH" | "DAILY_CASUAL")}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                >
                  <option value="INTERNAL_TECH">Kỹ thuật / Thợ Nội bộ</option>
                  <option value="DAILY_CASUAL">Thợ thời vụ / Công nhật</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Cấp bậc tay nghề
                </label>
                <select
                  name="skillLevel"
                  defaultValue={worker.skillLevel}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                >
                  <option value="LEAD">Tổ trưởng / CHT</option>
                  <option value="WORKER">Thợ chính</option>
                  <option value="HELPER">Thợ phụ / Đào rãnh</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Số điện thoại
                </label>
                <input
                  name="phone"
                  placeholder="09xx xxx xxx"
                  defaultValue={worker.phone ?? ""}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Phụ cấp công trình mặc định (VNĐ/ngày)
                </label>
                <input
                  name="defaultSiteAllowance"
                  type="number"
                  min={0}
                  step={1}
                  defaultValue={worker.defaultSiteAllowance}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>

              {workerType === "INTERNAL_TECH" ? (
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Lương tháng cơ bản (VNĐ/26 công)
                  </label>
                  <input
                    name="monthlyBaseSalary"
                    type="number"
                    min={0}
                    step={1}
                    defaultValue={worker.monthlyBaseSalary}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                  <input type="hidden" name="dailyWageRate" value="0" />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Đơn giá công nhật của nhân công nội bộ được đặt về 0.
                  </p>
                </div>
              ) : (
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Đơn giá công nhật (VNĐ/ngày)
                  </label>
                  <input
                    name="dailyWageRate"
                    type="number"
                    min={0}
                    step={1}
                    defaultValue={worker.dailyWageRate}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                  <input type="hidden" name="monthlyBaseSalary" value="0" />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Lương tháng cơ bản của thợ thời vụ được đặt về 0.
                  </p>
                </div>
              )}
            </div>

            <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50/60 p-3">
              <p className="mb-2 text-xs font-semibold text-slate-800">Hợp đồng lao động &amp; đóng bảo hiểm (dùng cho bảng lương tháng)</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Số hợp đồng</label>
                  <input name="contractNo" defaultValue={worker.contractNo ?? ""} placeholder="VD: HĐLĐ-2026-001" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Loại hợp đồng</label>
                  <select name="contractType" defaultValue={worker.contractType ?? "INDEFINITE"} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                    <option value="PROBATION">Thử việc</option>
                    <option value="FIXED">Xác định thời hạn</option>
                    <option value="INDEFINITE">Không xác định thời hạn</option>
                    <option value="SEASONAL">Thời vụ</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Ngày bắt đầu HĐ</label>
                  <input name="contractStartDate" type="date" defaultValue={(worker.contractStartDate ?? "").slice(0, 10)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Ngày kết thúc HĐ</label>
                  <input name="contractEndDate" type="date" defaultValue={(worker.contractEndDate ?? "").slice(0, 10)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Lương đóng BHXH/BHYT/BHTN (VNĐ/tháng)</label>
                  <input name="insuranceSalary" type="number" min={0} step={1} defaultValue={worker.insuranceSalary ?? 0} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  <p className="mt-1 text-[10px] text-slate-500">Để 0 nếu không thuộc diện đóng BHXH (thợ thời vụ).</p>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Số người phụ thuộc (giảm trừ thuế TNCN)</label>
                  <input name="dependentCount" type="number" min={0} max={20} step={1} defaultValue={worker.dependentCount ?? 0} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
              </div>
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={closeModal}
                className="rounded-lg border border-slate-200 px-3.5 py-2 text-sm"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {isPending ? "Đang lưu..." : "Lưu thay đổi"}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
