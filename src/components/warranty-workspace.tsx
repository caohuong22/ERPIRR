"use client";

import Link from "next/link";
import { type FormEvent, useState, useTransition } from "react";
import {
  createServiceTicketAction,
  createWarrantyRecordAction,
  deleteServiceTicketAction,
  deleteWarrantyRecordAction,
  resolveServiceTicketAction,
  updateServiceTicketAction,
  updateWarrantyRecordAction,
} from "@/app/warranty-actions";
import { EditModalButton } from "@/components/edit-modal";
import { SmartGrid, type SmartGridColumn } from "@/components/smart-grid";
import { StatusBadge } from "@/components/status-badge";
import { formatCompactVnd, formatVnd } from "@/lib/format";

const TICKET_TYPE_LABELS: Record<string, string> = {
  WARRANTY_FIX: "Sửa chữa bảo hành",
  SCHEDULED_PM: "Bảo trì định kỳ",
  PAID_SERVICE: "Dịch vụ thu phí",
};

const FREQ_LABELS: Record<string, string> = {
  NONE: "Không định kỳ",
  MONTHLY: "Hàng tháng",
  QUARTERLY: "Hàng quý",
};

function formatDateVN(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(d);
}

export interface WarrantyRow {
  id: string;
  contractNo: string;
  projectCode: string;
  projectName: string;
  startDate: string;
  endDate: string;
  maintenanceFrequency: string;
  nextPmDate: string | null;
  ticketCount: number;
  openTicketCount: number;
}

export interface TicketRow {
  id: string;
  ticketNo: string;
  projectCode: string;
  projectName: string;
  warrantyContractNo: string | null;
  ticketType: string;
  issueDescription: string;
  assignedTo: string | null;
  scheduledDate: string | null;
  resolvedAt: string | null;
  partsUsedCost: number;
  chargeAmount: number;
  status: string;
  createdAt: string;
}

function WarrantyCreateForm({
  projects,
  contracts,
}: {
  projects: { id: string; code: string; name: string }[];
  contracts: { id: string; contractNo: string; projectId: string }[];
}) {
  const [projectId, setProjectId] = useState(projects[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const projectContracts = contracts.filter((c) => c.projectId === projectId);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    const fd = new FormData(event.currentTarget);
    startTransition(async () => {
      const res = await createWarrantyRecordAction(fd);
      if (!res.ok) {
        setError(res.error ?? "Không tạo được hồ sơ bảo hành");
      } else {
        setSuccess("Đã tạo hồ sơ bảo hành.");
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <h2 className="text-sm font-bold text-slate-900">Tạo hồ sơ bảo hành</h2>
      <p className="mb-3 text-[11px] text-slate-500">Gắn với hợp đồng để theo dõi thời hạn & lịch bảo trì định kỳ.</p>
      {error && <p className="mb-2 rounded-lg bg-rose-50 px-3 py-1.5 text-xs text-rose-700">{error}</p>}
      {success && <p className="mb-2 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs text-emerald-700">{success}</p>}
      <div className="grid gap-2.5 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Dự án *</label>
          <select value={projectId} onChange={(e) => setProjectId(e.target.value)} name="projectId" required className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs">
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.code} — {p.name}</option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Hợp đồng *</label>
          <select name="contractId" required className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs">
            {projectContracts.length === 0 && <option value="">-- Dự án chưa có hợp đồng --</option>}
            {projectContracts.map((c) => (
              <option key={c.id} value={c.id}>{c.contractNo}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Bắt đầu *</label>
          <input type="date" name="startDate" required className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs" />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Kết thúc *</label>
          <input type="date" name="endDate" required className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs" />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Bảo trì định kỳ</label>
          <select name="maintenanceFrequency" defaultValue="QUARTERLY" className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs">
            <option value="QUARTERLY">Hàng quý</option>
            <option value="MONTHLY">Hàng tháng</option>
            <option value="NONE">Không định kỳ</option>
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Lần bảo trì kế tiếp</label>
          <input type="date" name="nextPmDate" className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs" />
        </div>
      </div>
      <div className="mt-3 flex justify-end">
        <button type="submit" disabled={pending} className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
          {pending ? "Đang lưu..." : "Tạo hồ sơ bảo hành"}
        </button>
      </div>
    </form>
  );
}

function TicketCreateForm({
  projects,
  warranties,
}: {
  projects: { id: string; code: string; name: string }[];
  warranties: { id: string; projectId: string; contractNo: string }[];
}) {
  const [projectId, setProjectId] = useState(projects[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const projectWarranties = warranties.filter((w) => w.projectId === projectId);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    const form = event.currentTarget;
    const fd = new FormData(form);
    startTransition(async () => {
      const res = await createServiceTicketAction(fd);
      if (!res.ok) {
        setError(res.error ?? "Không tạo được ticket");
      } else {
        setSuccess("Đã tạo ticket bảo hành / dịch vụ.");
        form.reset();
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <h2 className="text-sm font-bold text-slate-900">Tiếp nhận Ticket bảo hành / Service</h2>
      <p className="mb-3 text-[11px] text-slate-500">Ghi nhận sự cố, giao kỹ thuật viên và hẹn lịch xử lý.</p>
      {error && <p className="mb-2 rounded-lg bg-rose-50 px-3 py-1.5 text-xs text-rose-700">{error}</p>}
      {success && <p className="mb-2 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs text-emerald-700">{success}</p>}
      <div className="grid gap-2.5 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Dự án *</label>
          <select value={projectId} onChange={(e) => setProjectId(e.target.value)} name="projectId" required className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs">
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.code} — {p.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Hồ sơ bảo hành (tùy chọn)</label>
          <select name="warrantyRecordId" className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs">
            <option value="">-- Không gắn / Dịch vụ lẻ --</option>
            {projectWarranties.map((w) => (
              <option key={w.id} value={w.id}>HĐ {w.contractNo}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Loại ticket *</label>
          <select name="ticketType" required className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs">
            <option value="WARRANTY_FIX">Sửa chữa bảo hành</option>
            <option value="SCHEDULED_PM">Bảo trì định kỳ</option>
            <option value="PAID_SERVICE">Dịch vụ thu phí</option>
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Giao kỹ thuật viên</label>
          <input type="text" name="assignedTo" placeholder="Tên KTV / tổ xử lý" className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs" />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Ngày hẹn xử lý</label>
          <input type="date" name="scheduledDate" className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs" />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Phí dịch vụ dự kiến (VNĐ)</label>
          <input type="number" name="chargeAmount" min="0" step="1" defaultValue="0" className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs" />
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Mô tả sự cố / yêu cầu *</label>
          <textarea name="issueDescription" rows={2} required placeholder="VD: Béc phun Zone 2 yếu áp, nghi tắc lọc đầu nguồn..." className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs" />
        </div>
      </div>
      <div className="mt-3 flex justify-end">
        <button type="submit" disabled={pending} className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
          {pending ? "Đang lưu..." : "Tạo ticket"}
        </button>
      </div>
    </form>
  );
}

function ResolveTicketForm({ ticket }: { ticket: TicketRow }) {
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    const fd = new FormData(event.currentTarget);
    startTransition(async () => {
      const res = await resolveServiceTicketAction(fd);
      if (!res.ok) setError(res.error ?? "Không hoàn tất được ticket");
      else setSuccess("Đã đánh dấu hoàn tất ticket.");
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 text-xs">
      <h3 className="font-semibold text-slate-800">Hoàn tất xử lý</h3>
      {error && <p className="rounded-lg bg-rose-50 px-3 py-1.5 text-rose-700">{error}</p>}
      {success && <p className="rounded-lg bg-emerald-50 px-3 py-1.5 text-emerald-700">{success}</p>}
      <input type="hidden" name="ticketId" value={ticket.id} />
      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Chi phí vật tư (VNĐ)</label>
          <input type="number" name="partsUsedCost" min="0" step="1" defaultValue={ticket.partsUsedCost} className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs" />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Phí thu khách (VNĐ)</label>
          <input type="number" name="chargeAmount" min="0" step="1" defaultValue={ticket.chargeAmount} className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs" />
        </div>
      </div>
      <button type="submit" disabled={pending} className="w-full rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
        {pending ? "Đang lưu..." : "Đánh dấu hoàn tất (RESOLVED)"}
      </button>
    </form>
  );
}

export function WarrantyWorkspace({
  projects,
  contracts,
  warranties,
  tickets,
  canManage,
  canManageWarranty = false,
  canDeleteTicket = false,
}: {
  projects: { id: string; code: string; name: string }[];
  contracts: { id: string; contractNo: string; projectId: string }[];
  warranties: WarrantyRow[];
  tickets: TicketRow[];
  canManage: boolean;
  canManageWarranty?: boolean;
  canDeleteTicket?: boolean;
}) {
  const warrantyColumns: SmartGridColumn<WarrantyRow>[] = [
    {
      id: "project",
      header: "Dự án / Hợp đồng",
      value: (r) => `${r.projectCode} ${r.contractNo}`,
      cell: (r) => (
        <div>
          <p className="font-mono text-[11px] font-bold text-emerald-700">{r.projectCode}</p>
          <p className="text-xs font-semibold text-slate-800">HĐ {r.contractNo}</p>
          <p className="text-[11px] text-slate-500">{r.projectName}</p>
        </div>
      ),
      groupable: true,
      exportValue: (r) => `${r.projectCode} — ${r.contractNo}`,
      exportHeader: "Dự án / Hợp đồng",
    },
    {
      id: "period",
      header: "Thời hạn bảo hành",
      value: (r) => r.endDate,
      cell: (r) => (
        <span className="text-xs text-slate-700">
          {formatDateVN(r.startDate)} → {formatDateVN(r.endDate)}
        </span>
      ),
      exportValue: (r) => `${formatDateVN(r.startDate)} → ${formatDateVN(r.endDate)}`,
      exportHeader: "Thời hạn bảo hành",
    },
    {
      id: "freq",
      header: "Bảo trì định kỳ",
      value: (r) => r.maintenanceFrequency,
      cell: (r) => <span className="text-xs text-slate-700">{FREQ_LABELS[r.maintenanceFrequency] ?? r.maintenanceFrequency}</span>,
      exportValue: (r) => FREQ_LABELS[r.maintenanceFrequency] ?? r.maintenanceFrequency,
    },
    {
      id: "nextPm",
      header: "Bảo trì kế tiếp",
      value: (r) => r.nextPmDate ?? "",
      cell: (r) => <span className="text-xs text-slate-700">{formatDateVN(r.nextPmDate)}</span>,
      exportValue: (r) => formatDateVN(r.nextPmDate),
    },
    {
      id: "tickets",
      header: "Ticket mở / tổng",
      value: (r) => r.openTicketCount,
      numeric: true,
      cell: (r) => (
        <span className="text-xs font-semibold tabular-nums text-slate-800">
          {r.openTicketCount} / {r.ticketCount}
        </span>
      ),
      exportValue: (r) => `${r.openTicketCount}/${r.ticketCount}`,
      exportHeader: "Ticket mở/tổng",
    },
  ];

  const ticketColumns: SmartGridColumn<TicketRow>[] = [
    {
      id: "ticketNo",
      header: "Số ticket",
      value: (r) => r.ticketNo,
      cell: (r) => <span className="font-mono text-xs font-bold text-slate-900">{r.ticketNo}</span>,
    },
    {
      id: "projectCode",
      header: "Dự án",
      value: (r) => r.projectCode,
      groupable: true,
      cell: (r) => (
        <Link
          href={`/projects?q=${encodeURIComponent(r.projectCode)}`}
          onClick={(e) => e.stopPropagation()}
          className="font-mono text-[11px] font-bold text-emerald-700 hover:underline"
        >
          {r.projectCode}
        </Link>
      ),
    },
    {
      id: "ticketType",
      header: "Loại",
      value: (r) => r.ticketType,
      groupable: true,
      cell: (r) => <span className="text-xs text-slate-700">{TICKET_TYPE_LABELS[r.ticketType] ?? r.ticketType}</span>,
      exportValue: (r) => TICKET_TYPE_LABELS[r.ticketType] ?? r.ticketType,
    },
    {
      id: "issue",
      header: "Mô tả sự cố",
      value: (r) => r.issueDescription,
      cell: (r) => (
        <span className="block max-w-[320px] truncate text-xs text-slate-800" title={r.issueDescription}>
          {r.issueDescription}
        </span>
      ),
    },
    {
      id: "assignedTo",
      header: "KTV / Tổ xử lý",
      value: (r) => r.assignedTo ?? "",
      cell: (r) => <span className="text-xs text-slate-700">{r.assignedTo || "—"}</span>,
    },
    {
      id: "scheduledDate",
      header: "Lịch xử lý",
      value: (r) => r.scheduledDate ?? "",
      cell: (r) => <span className="text-xs text-slate-600">{formatDateVN(r.scheduledDate)}</span>,
      exportValue: (r) => formatDateVN(r.scheduledDate),
    },
    {
      id: "status",
      header: "Trạng thái",
      value: (r) => r.status,
      groupable: true,
      cell: (r) => <StatusBadge value={r.status} />,
      exportValue: (r) => r.status,
    },
    {
      id: "chargeAmount",
      header: "Phí thu",
      value: (r) => r.chargeAmount,
      numeric: true,
      cell: (r) => <span className="text-xs font-semibold tabular-nums text-slate-900">{formatCompactVnd(r.chargeAmount)}</span>,
      exportHeader: "Phí thu (VNĐ)",
      exportValue: (r) => Math.round(r.chargeAmount),
    },
  ];

  return (
    <div className="space-y-6">
      {canManage && (
        <div className="grid gap-4 lg:grid-cols-2">
          <WarrantyCreateForm
            projects={projects}
            contracts={contracts.map((c) => ({ id: c.id, contractNo: c.contractNo, projectId: c.projectId }))}
          />
          <TicketCreateForm
            projects={projects}
            warranties={warranties.map((w) => ({ id: w.id, projectId: projects.find((p) => p.code === w.projectCode)?.id ?? "", contractNo: w.contractNo }))}
          />
        </div>
      )}

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-slate-900">Ticket bảo hành &amp; dịch vụ ({tickets.length})</h2>
        <SmartGrid
          rows={tickets}
          columns={ticketColumns}
          getRowId={(r) => r.id}
          searchText={(r) => `${r.ticketNo} ${r.projectCode} ${r.projectName} ${TICKET_TYPE_LABELS[r.ticketType] ?? r.ticketType} ${r.issueDescription} ${r.assignedTo ?? ""}`}
          searchPlaceholder="Tìm không dấu: số ticket, dự án, mô tả sự cố, KTV..."
          filters={[
            { id: "status", label: "Tất cả trạng thái", options: [{ value: "OPEN", label: "Mới tiếp nhận" }, { value: "IN_PROGRESS", label: "Đang xử lý" }, { value: "RESOLVED", label: "Đã xử lý" }], value: (r) => r.status },
            { id: "type", label: "Tất cả loại", options: Object.entries(TICKET_TYPE_LABELS).map(([value, label]) => ({ value, label })), value: (r) => r.ticketType },
          ]}
          groups={[
            { id: "status", label: "Trạng thái" },
            { id: "ticketType", label: "Loại ticket", format: (v) => TICKET_TYPE_LABELS[v] ?? v },
            { id: "projectCode", label: "Dự án" },
          ]}
          exportFileName="ERPIRR-Ticket-bao-hanh"
          viewModule="WARRANTY_TICKETS"
          emptyText="Chưa có ticket bảo hành / dịch vụ."
          rowActions={
            canManage
              ? (r) => (
                  <EditModalButton
                    title={`Sửa ticket ${r.ticketNo}`}
                    description={`${r.projectCode} — ${r.projectName}`}
                    action={updateServiceTicketAction}
                    hiddenFields={{ id: r.id }}
                    fields={[
                      {
                        name: "ticketType",
                        label: "Loại ticket *",
                        type: "select",
                        options: Object.entries(TICKET_TYPE_LABELS).map(([value, label]) => ({ value, label })),
                        defaultValue: r.ticketType,
                        required: true,
                      },
                      {
                        name: "issueDescription",
                        label: "Mô tả sự cố / công việc *",
                        type: "textarea",
                        defaultValue: r.issueDescription,
                        required: true,
                        fullWidth: true,
                      },
                      { name: "assignedTo", label: "KTV / Tổ xử lý", defaultValue: r.assignedTo ?? "" },
                      {
                        name: "scheduledDate",
                        label: "Ngày hẹn xử lý",
                        type: "date",
                        defaultValue: r.scheduledDate ? r.scheduledDate.slice(0, 10) : "",
                      },
                      {
                        name: "chargeAmount",
                        label: "Phí thu (VNĐ)",
                        type: "number",
                        min: 0,
                        defaultValue: r.chargeAmount,
                      },
                    ]}
                    deleteAction={canDeleteTicket ? deleteServiceTicketAction : undefined}
                    deleteConfirmText={`Xoá ticket ${r.ticketNo} (${r.ticketType})?`}
                  />
                )
              : undefined
          }
          footerSummary={(filtered) => (
            <span>
              {filtered.length} ticket · Đang mở: {filtered.filter((r) => r.status !== "RESOLVED").length} · Phí thu:{" "}
              <strong className="text-slate-900">{formatCompactVnd(filtered.reduce((s, r) => s + r.chargeAmount, 0))}</strong>
            </span>
          )}
          renderDrawerTitle={(r) => (
            <div>
              <p className="font-mono text-[11px] font-bold text-emerald-700">{r.ticketNo}</p>
              <h2 className="text-base font-bold text-slate-900">{TICKET_TYPE_LABELS[r.ticketType] ?? r.ticketType}</h2>
              <p className="text-xs text-slate-500">{r.projectCode} — {r.projectName}</p>
            </div>
          )}
          renderDrawer={(r) => (
            <div className="space-y-4 text-xs">
              <dl className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                <div>
                  <dt className="text-slate-500">Trạng thái</dt>
                  <dd className="mt-0.5"><StatusBadge value={r.status} /></dd>
                </div>
                <div>
                  <dt className="text-slate-500">Hồ sơ bảo hành</dt>
                  <dd className="font-medium text-slate-800">{r.warrantyContractNo ? `HĐ ${r.warrantyContractNo}` : "Dịch vụ lẻ"}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">KTV / Tổ xử lý</dt>
                  <dd className="font-medium text-slate-800">{r.assignedTo || "—"}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Lịch xử lý</dt>
                  <dd className="font-medium text-slate-800">{formatDateVN(r.scheduledDate)}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Chi phí vật tư</dt>
                  <dd className="font-medium text-slate-800">{formatVnd(r.partsUsedCost)}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Phí thu khách</dt>
                  <dd className="font-semibold text-slate-900">{formatVnd(r.chargeAmount)}</dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-slate-500">Mô tả sự cố</dt>
                  <dd className="font-medium text-slate-800">{r.issueDescription}</dd>
                </div>
                {r.resolvedAt && (
                  <div className="col-span-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-700">
                    Hoàn tất lúc {formatDateVN(r.resolvedAt)}
                  </div>
                )}
              </dl>
              {canManage && r.status !== "RESOLVED" && <ResolveTicketForm ticket={r} />}
            </div>
          )}
        />
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-slate-900">Hồ sơ bảo hành ({warranties.length})</h2>
        <SmartGrid
          rows={warranties}
          columns={warrantyColumns}
          getRowId={(r) => r.id}
          searchText={(r) => `${r.projectCode} ${r.projectName} ${r.contractNo} ${FREQ_LABELS[r.maintenanceFrequency] ?? r.maintenanceFrequency}`}
          searchPlaceholder="Tìm không dấu: dự án, hợp đồng..."
          filters={[
            { id: "freq", label: "Tất cả chu kỳ", options: Object.entries(FREQ_LABELS).map(([value, label]) => ({ value, label })), value: (r) => r.maintenanceFrequency },
          ]}
          groups={[
            { id: "projectCode", label: "Dự án" },
            { id: "freq", label: "Chu kỳ bảo trì", format: (v) => FREQ_LABELS[v] ?? v },
          ]}
          exportFileName="ERPIRR-Ho-so-bao-hanh"
          viewModule="WARRANTY_RECORDS"
          emptyText="Chưa có hồ sơ bảo hành."
          rowActions={
            canManageWarranty
              ? (r) => (
                  <EditModalButton
                    title={`Sửa hồ sơ bảo hành — HĐ ${r.contractNo}`}
                    description={`${r.projectCode} — ${r.projectName}`}
                    action={updateWarrantyRecordAction}
                    hiddenFields={{ id: r.id }}
                    fields={[
                      {
                        name: "startDate",
                        label: "Ngày bắt đầu bảo hành *",
                        type: "date",
                        defaultValue: r.startDate.slice(0, 10),
                        required: true,
                      },
                      {
                        name: "endDate",
                        label: "Ngày kết thúc bảo hành *",
                        type: "date",
                        defaultValue: r.endDate.slice(0, 10),
                        required: true,
                      },
                      {
                        name: "maintenanceFrequency",
                        label: "Bảo trì định kỳ",
                        type: "select",
                        options: Object.entries(FREQ_LABELS).map(([value, label]) => ({ value, label })),
                        defaultValue: r.maintenanceFrequency,
                      },
                      {
                        name: "nextPmDate",
                        label: "Lần bảo trì kế tiếp",
                        type: "date",
                        defaultValue: r.nextPmDate ? r.nextPmDate.slice(0, 10) : "",
                      },
                    ]}
                    deleteAction={deleteWarrantyRecordAction}
                    deleteConfirmText={`Xoá hồ sơ bảo hành của hợp đồng ${r.contractNo}?`}
                  />
                )
              : undefined
          }
          footerSummary={(filtered) => (
            <span>
              {filtered.length} hồ sơ bảo hành · Tổng ticket mở: {filtered.reduce((s, r) => s + r.openTicketCount, 0)}
            </span>
          )}
        />
      </section>
    </div>
  );
}
