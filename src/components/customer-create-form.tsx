"use client";

import { useState, useTransition } from "react";
import { UserPlus } from "lucide-react";
import { createCustomerAction } from "@/app/workforce-actions";

export function CustomerCreateForm() {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(formData: FormData) {
    setError(null);
    startTransition(async () => {
      const res = await createCustomerAction(formData);
      if (!res.ok) setError(res.error ?? "Không thể tạo khách hàng");
      else setOpen(false);
    });
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
      >
        <UserPlus className="h-4 w-4" />
        <span>Thêm Khách hàng</span>
      </button>

      {open && (
        <form
          action={handleSubmit}
          className="mt-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
        >
          <h3 className="mb-3 text-sm font-semibold text-slate-900">
            Thêm Chủ đầu tư / Tổng thầu / Chủ trang trại
          </h3>
          {error && (
            <p className="mb-2 rounded bg-rose-50 px-3 py-1.5 text-xs text-rose-700">
              {error}
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <input
              name="name"
              required
              placeholder="Tên khách hàng / Công ty *"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <select
              name="customerType"
              defaultValue="INDIVIDUAL"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="INDIVIDUAL">Chủ đầu tư cá nhân / Biệt thự</option>
              <option value="CONTRACTOR">Tổng thầu XD / Cảnh quan</option>
              <option value="FARM">Chủ trang trại / Farm</option>
              <option value="DEALER">Đại lý vật tư</option>
            </select>
            <input
              name="phone"
              placeholder="Số điện thoại"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              name="email"
              type="email"
              placeholder="Email"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              name="taxCode"
              placeholder="Mã số thuế"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              name="creditLimit"
              type="number"
              min={0}
              step={1000}
              placeholder="Hạn mức công nợ (đ)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              name="billingAddress"
              placeholder="Địa chỉ"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
            />
          </div>
          <div className="mt-3 flex justify-end gap-2">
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
              className="rounded bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white"
            >
              {isPending ? "Đang lưu..." : "Lưu Khách hàng"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
