const STATUS_STYLES: Record<string, { label: string; classes: string }> = {
  LEAD: { label: "Tiềm năng", classes: "bg-slate-100 text-slate-700 border-slate-200" },
  SURVEYING: { label: "Đang khảo sát", classes: "bg-amber-50 text-amber-700 border-amber-200" },
  EXECUTING: { label: "Đang thi công", classes: "bg-sky-50 text-sky-700 border-sky-200" },
  QUOTING: { label: "Đang báo giá", classes: "bg-amber-50 text-amber-700 border-amber-200" },
  SIGNED: { label: "Đã ký HĐ", classes: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  COMMISSIONING: { label: "Chạy thử Zone", classes: "bg-violet-50 text-violet-700 border-violet-200" },
  HANDED_OVER: { label: "Đã bàn giao", classes: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  WARRANTY: { label: "Đang bảo hành", classes: "bg-teal-50 text-teal-700 border-teal-200" },
  CLOSED: { label: "Đã đóng", classes: "bg-slate-100 text-slate-600 border-slate-200" },
  CANCELLED: { label: "Đã hủy", classes: "bg-rose-50 text-rose-700 border-rose-200" },
  LANDSCAPE: { label: "Cảnh quan", classes: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  AGRICULTURE: { label: "Nông nghiệp", classes: "bg-lime-50 text-lime-700 border-lime-200" },
  APPROVED: { label: "Đã duyệt", classes: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  DRAFT: { label: "Bản nháp", classes: "bg-slate-100 text-slate-700 border-slate-200" },
  SUBMITTED: { label: "Chờ duyệt", classes: "bg-amber-50 text-amber-700 border-amber-200" },
  SUPERSEDED: { label: "Bị thay thế", classes: "bg-slate-100 text-slate-500 border-slate-200" },
  PAID: { label: "Đã thanh toán", classes: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  INVOICED: { label: "Đã xuất IPC", classes: "bg-sky-50 text-sky-700 border-sky-200" },
  PENDING: { label: "Chờ thực hiện", classes: "bg-slate-100 text-slate-600 border-slate-200" },
  OK: { label: "Trong ngân sách", classes: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  WARNING: { label: "Sắp chạm trần (≥90%)", classes: "bg-amber-50 text-amber-700 border-amber-200" },
  OVER_BUDGET: { label: "Vượt ngân sách", classes: "bg-rose-50 text-rose-700 border-rose-200" },
  IN_PROGRESS: { label: "Đang làm", classes: "bg-sky-50 text-sky-700 border-sky-200" },
  READY_FOR_WIR: { label: "Sẵn sàng WIR", classes: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  BLOCKED: { label: "Vướng mặt bằng", classes: "bg-rose-50 text-rose-700 border-rose-200" },
  DISBURSED: { label: "Đã giải ngân", classes: "bg-sky-50 text-sky-700 border-sky-200" },
  REJECTED: { label: "Từ chối", classes: "bg-rose-50 text-rose-700 border-rose-200" },
  ACCEPTED: { label: "Đã xác nhận", classes: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  OPEN: { label: "Mới tiếp nhận", classes: "bg-amber-50 text-amber-700 border-amber-200" },
  RESOLVED: { label: "Đã xử lý", classes: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  PENDING_APPROVAL: { label: "Chờ duyệt", classes: "bg-amber-50 text-amber-700 border-amber-200" },
  FULFILLED: { label: "Đã đáp ứng", classes: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  SENT: { label: "Đã gửi NCC", classes: "bg-sky-50 text-sky-700 border-sky-200" },
  PARTIAL_RECEIVED: { label: "Nhập một phần", classes: "bg-amber-50 text-amber-700 border-amber-200" },
  RECEIVED: { label: "Đã nhận hàng", classes: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  UNPAID: { label: "Chưa thanh toán", classes: "bg-amber-50 text-amber-700 border-amber-200" },
  PARTIAL_PAID: { label: "Thanh toán một phần", classes: "bg-sky-50 text-sky-700 border-sky-200" },
};

export function getStatusLabel(value: string): string {
  return STATUS_STYLES[value]?.label ?? value;
}

export function StatusBadge({ value }: { value: string }) {
  const entry = STATUS_STYLES[value] ?? {
    label: value,
    classes: "bg-slate-100 text-slate-700 border-slate-200",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${entry.classes}`}
    >
      {entry.label}
    </span>
  );
}
