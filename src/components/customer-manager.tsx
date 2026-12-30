"use client";

import { useState, useTransition } from "react";
import { Pencil, Users, X } from "lucide-react";
import { updateCustomerAction } from "@/app/workforce-actions";
import { formatVnd } from "@/lib/format";

export interface CustomerManagerRow {
  id: string;
  code: string;
  name: string;
  customerType: string;
  phone: string | null;
  email: string | null;
  taxCode: string | null;
  billingAddress: string | null;
  creditLimit: number;
}

const CUSTOMER_TYPE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "INDIVIDUAL", label: "Chủ đầu tư cá nhân / Biệt thự" },
  { value: "CONTRACTOR", label: "Tổng thầu XD / Cảnh quan" },
  { value: "FARM", label: "Chủ trang trại / Farm" },
  { value: "DEALER", label: "Đại lý vật tư" },
];

const CUSTOMER_TYPE_LABELS: Record<string, string> = {
  INDIVIDUAL: "Cá nhân / Biệt thự",
  CONTRACTOR: "Tổng thầu XD",
  FARM: "Trang trại / Farm",
  DEALER: "Đại lý vật tư",
};

export function CustomerManager({
  customers,
  canEdit,
}: {
  customers: CustomerManagerRow[];
  canEdit: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const editing = customers.find((c) => c.id === editingId) ?? null;

  function closePanel() {
    setOpen(false);
    setEditingId(null);
    setError(null);
    setNotice(null);
  }

  function handleUpdate(formData: FormData) {
    setError(null);
    setNotice(null);
    const code = editing?.code ?? "";
    startTransition(async () => {
      const res = await updateCustomerAction(formData);
      if (!res.ok) {
        setError(res.error ?? "Không thể cập nhật khách hàng");
        return;
      }
      setEditingId(null);
      setNotice(`Đã cập nhật khách hàng ${code}.`);
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => (open ? closePanel() : setOpen(true))}
        className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
      >
        <Users className="h-4 w-4" />
        <span>Khách hàng ({customers.length})</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Danh sách khách hàng"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closePanel();
          }}
        >
          <div className="my-6 w-full max-w-5xl rounded-xl bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Danh sách Khách hàng / Chủ đầu tư
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {canEdit
                    ? "Bấm “Sửa” để cập nhật thông tin khách hàng."
                    : "Chỉ Giám đốc (CEO) hoặc Kinh doanh được phép sửa khách hàng."}
                </p>
              </div>
              <button
                type="button"
                onClick={closePanel}
                aria-label="Đóng"
                className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {notice && (
              <p className="mt-3 rounded bg-emerald-50 px-3 py-1.5 text-xs text-emerald-700">
                {notice}
              </p>
            )}
            {error && (
              <p className="mt-3 rounded bg-rose-50 px-3 py-1.5 text-xs text-rose-700">
                {error}
              </p>
            )}

            {editing && (
              <form
                key={editing.id}
                action={handleUpdate}
                className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4"
              >
                <input type="hidden" name="id" value={editing.id} />
                <h3 className="mb-3 text-sm font-semibold text-slate-900">
                  Sửa khách hàng {editing.code}
                </h3>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
                    Tên khách hàng / Công ty *
                    <input
                      name="name"
                      required
                      minLength={2}
                      defaultValue={editing.name}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
                    Loại khách hàng
                    <select
                      name="customerType"
                      defaultValue={editing.customerType}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                    >
                      {CUSTOMER_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
                    Số điện thoại
                    <input
                      name="phone"
                      defaultValue={editing.phone ?? ""}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
                    Email
                    <input
                      name="email"
                      type="email"
                      defaultValue={editing.email ?? ""}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
                    Mã số thuế
                    <input
                      name="taxCode"
                      defaultValue={editing.taxCode ?? ""}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
                    Hạn mức công nợ (đ)
                    <input
                      name="creditLimit"
                      type="number"
                      min={0}
                      step={1000}
                      defaultValue={editing.creditLimit}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 sm:col-span-2 lg:col-span-3">
                    Địa chỉ thanh toán / Xuất hóa đơn
                    <input
                      name="billingAddress"
                      defaultValue={editing.billingAddress ?? ""}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                    />
                  </label>
                </div>
                <div className="mt-3 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(null);
                      setError(null);
                    }}
                    className="rounded border border-slate-200 bg-white px-3 py-1.5 text-xs"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={isPending}
                    className="rounded bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
                  >
                    {isPending ? "Đang lưu..." : "Lưu thay đổi"}
                  </button>
                </div>
              </form>
            )}

            <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full min-w-[860px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Mã</th>
                    <th className="px-3 py-2">Tên khách hàng</th>
                    <th className="px-3 py-2">Loại</th>
                    <th className="px-3 py-2">Liên hệ</th>
                    <th className="px-3 py-2">MST</th>
                    <th className="px-3 py-2">Địa chỉ</th>
                    <th className="px-3 py-2 text-right">Hạn mức công nợ</th>
                    {canEdit && <th className="px-3 py-2 text-right">Thao tác</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {customers.length === 0 && (
                    <tr>
                      <td
                        colSpan={canEdit ? 8 : 7}
                        className="px-3 py-6 text-center text-sm text-slate-500"
                      >
                        Chưa có khách hàng nào.
                      </td>
                    </tr>
                  )}
                  {customers.map((c) => (
                    <tr key={c.id} className={editingId === c.id ? "bg-amber-50/60" : undefined}>
                      <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-slate-600">
                        {c.code}
                      </td>
                      <td className="px-3 py-2 font-medium text-slate-900">{c.name}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-xs text-slate-600">
                        {CUSTOMER_TYPE_LABELS[c.customerType] ?? c.customerType}
                      </td>
                      <td className="px-3 py-2 text-xs text-slate-600">
                        <div>{c.phone || "—"}</div>
                        {c.email && <div className="text-slate-400">{c.email}</div>}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-xs text-slate-600">
                        {c.taxCode || "—"}
                      </td>
                      <td className="max-w-[220px] px-3 py-2 text-xs text-slate-600">
                        {c.billingAddress || "—"}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right text-xs font-medium text-slate-700">
                        {formatVnd(c.creditLimit)}
                      </td>
                      {canEdit && (
                        <td className="whitespace-nowrap px-3 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(c.id);
                              setError(null);
                              setNotice(null);
                            }}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Pencil className="h-3 w-3" />
                            Sửa
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
