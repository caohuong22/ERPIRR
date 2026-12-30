"use client";

import { updateTimesheetAction } from "@/app/actions";
import { EditModalButton } from "@/components/edit-modal";
import { SmartGrid, type SmartGridColumn } from "@/components/smart-grid";
import { formatCompactVnd, formatNumber, formatVnd } from "@/lib/format";

const SHIFT_LABELS: Record<string, string> = {
  FULL_DAY: "Cả ngày",
  MORNING: "Ca sáng",
  AFTERNOON: "Ca chiều",
};

const WORKER_TYPE_LABELS: Record<string, string> = {
  INTERNAL_TECH: "Nội bộ",
  DAILY_CASUAL: "Công nhật",
};

export interface TimesheetGridRow {
  id: string;
  workDate: string;
  dsrReportNo: string | null;
  projectCode: string;
  projectName: string;
  workerCode: string;
  workerName: string;
  workerType: string;
  shift: string;
  workUnits: number;
  overtimeHours: number;
  siteAllowanceAmount: number;
  computedLaborCost: number;
  note: string | null;
  approvedBy: string | null;
}

function formatDateVN(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  }).format(d);
}

export function TimesheetsGrid({
  rows,
  canEdit = false,
}: {
  rows: TimesheetGridRow[];
  canEdit?: boolean;
}) {
  const projectOptions = Array.from(new Set(rows.map((r) => r.projectCode)))
    .sort()
    .map((code) => ({ value: code, label: code }));
  const shiftOptions = Object.entries(SHIFT_LABELS).map(([value, label]) => ({ value, label }));
  const typeOptions = Object.entries(WORKER_TYPE_LABELS).map(([value, label]) => ({ value, label }));

  const columns: SmartGridColumn<TimesheetGridRow>[] = [
    {
      id: "workDate",
      header: "Ngày",
      value: (r) => r.workDate,
      cell: (r) => <span className="text-xs font-medium text-slate-800">{formatDateVN(r.workDate)}</span>,
      exportValue: (r) => formatDateVN(r.workDate),
    },
    {
      id: "shift",
      header: "Ca",
      value: (r) => r.shift,
      groupable: true,
      cell: (r) => (
        <span className="text-xs text-slate-700">
          {SHIFT_LABELS[r.shift] ?? r.shift}
          {r.dsrReportNo ? <span className="block text-[10px] text-slate-400">{r.dsrReportNo}</span> : null}
        </span>
      ),
      exportHeader: "Ca làm việc",
      exportValue: (r) => SHIFT_LABELS[r.shift] ?? r.shift,
    },
    {
      id: "projectCode",
      header: "Dự án",
      value: (r) => r.projectCode,
      groupable: true,
      cell: (r) => <span className="font-mono text-[11px] font-bold text-slate-700">{r.projectCode}</span>,
    },
    {
      id: "worker",
      header: "Nhân công",
      value: (r) => `${r.workerCode} ${r.workerName}`,
      cell: (r) => (
        <div>
          <p className="text-xs font-semibold text-slate-900">{r.workerName}</p>
          <p className="text-[11px] text-slate-500">
            {r.workerCode} · {WORKER_TYPE_LABELS[r.workerType] ?? r.workerType}
          </p>
        </div>
      ),
      exportValue: (r) => `${r.workerCode} — ${r.workerName}`,
      exportHeader: "Nhân công",
    },
    {
      id: "workUnits",
      header: "Công",
      value: (r) => r.workUnits,
      numeric: true,
      cell: (r) => <span className="text-xs tabular-nums text-slate-700">{r.workUnits}</span>,
      exportValue: (r) => r.workUnits,
    },
    {
      id: "overtimeHours",
      header: "Tăng ca (h)",
      value: (r) => r.overtimeHours,
      numeric: true,
      cell: (r) => <span className="text-xs tabular-nums text-slate-700">{r.overtimeHours}</span>,
      exportValue: (r) => r.overtimeHours,
    },
    {
      id: "siteAllowanceAmount",
      header: "Phụ cấp",
      value: (r) => r.siteAllowanceAmount,
      numeric: true,
      cell: (r) => (
        <span className="text-xs tabular-nums text-slate-700">{formatCompactVnd(r.siteAllowanceAmount)}</span>
      ),
      exportValue: (r) => Math.round(r.siteAllowanceAmount),
    },
    {
      id: "computedLaborCost",
      header: "Lương tính",
      value: (r) => r.computedLaborCost,
      numeric: true,
      cell: (r) => (
        <span className="text-xs font-semibold tabular-nums text-emerald-700">
          {formatCompactVnd(r.computedLaborCost)}
        </span>
      ),
      exportHeader: "Lương tính (VNĐ)",
      exportValue: (r) => Math.round(r.computedLaborCost),
    },
    {
      id: "note",
      header: "Ghi chú",
      value: (r) => r.note ?? "",
      cell: (r) => (
        <span className="block max-w-[220px] truncate text-xs text-slate-600" title={r.note ?? ""}>
          {r.note || "—"}
        </span>
      ),
    },
  ];

  return (
    <SmartGrid
      rows={rows}
      columns={columns}
      getRowId={(r) => r.id}
      searchText={(r) =>
        `${r.workerCode} ${r.workerName} ${r.projectCode} ${r.projectName} ${r.dsrReportNo ?? ""} ${
          SHIFT_LABELS[r.shift] ?? r.shift
        } ${r.note ?? ""}`
      }
      searchPlaceholder="Tìm không dấu: thợ, dự án, mã DSR, ghi chú..."
      filters={[
        { id: "project", label: "Tất cả dự án", options: projectOptions, value: (r) => r.projectCode },
        { id: "shift", label: "Tất cả ca", options: shiftOptions, value: (r) => r.shift },
        { id: "workerType", label: "Tất cả loại thợ", options: typeOptions, value: (r) => r.workerType },
      ]}
      groups={[
        { id: "projectCode", label: "Dự án" },
        { id: "shift", label: "Ca làm việc", format: (v) => SHIFT_LABELS[v] ?? v },
        { id: "workerType", label: "Loại thợ", format: (v) => WORKER_TYPE_LABELS[v] ?? v },
      ]}
      initialSorting={[{ id: "workDate", desc: true }]}
      exportFileName="ERPIRR-Bang-cong"
      viewModule="SITEWORK_TIMESHEETS"
      emptyText="Chưa có dữ liệu chấm công."
      rowActions={(r) => {
        if (!canEdit) return null;
        return (
          <EditModalButton
            title={`Sửa chấm công ${r.workerName} — ${formatDateVN(r.workDate)}`}
            description={`${r.projectCode}${r.dsrReportNo ? ` · ${r.dsrReportNo}` : ""} · DSR đã duyệt sẽ được tính lại lương ngay (nếu kỳ lương chưa khóa).`}
            action={updateTimesheetAction}
            hiddenFields={{ id: r.id }}
            fields={[
              {
                name: "shift",
                label: "Ca làm việc *",
                type: "select",
                options: shiftOptions,
                defaultValue: r.shift,
                required: true,
              },
              {
                name: "workUnits",
                label: "Số công (FULL_DAY: 0.5–3) *",
                type: "number",
                min: 0.5,
                max: 3,
                step: 0.5,
                defaultValue: r.workUnits,
                required: true,
                help: "Ca sáng/chiều luôn tính 0.5 công.",
              },
              {
                name: "overtimeHours",
                label: "Tăng ca (giờ)",
                type: "number",
                min: 0,
                step: 0.5,
                defaultValue: r.overtimeHours,
              },
              {
                name: "siteAllowanceAmount",
                label: "Phụ cấp công trình (VNĐ)",
                type: "number",
                min: 0,
                step: 1000,
                defaultValue: r.siteAllowanceAmount,
              },
              { name: "note", label: "Ghi chú", type: "textarea", defaultValue: r.note ?? "", fullWidth: true },
            ]}
            triggerLabel="Sửa"
            submitLabel="Lưu chấm công"
          />
        );
      }}
      footerSummary={(filtered) => (
        <>
          <span>
            {filtered.length} lượt chấm công ·{" "}
            <strong className="text-slate-900">{formatNumber(filtered.reduce((s, r) => s + r.workUnits, 0))}</strong> công ·{" "}
            {formatNumber(filtered.reduce((s, r) => s + r.overtimeHours, 0))}h tăng ca
          </span>
          <span>
            Tổng lương:{" "}
            <strong className="text-emerald-700">
              {formatCompactVnd(filtered.reduce((s, r) => s + r.computedLaborCost, 0))}
            </strong>
          </span>
        </>
      )}
      renderDrawerTitle={(r) => (
        <div>
          <p className="font-mono text-[11px] font-bold text-emerald-700">{r.workerCode}</p>
          <h2 className="text-base font-bold text-slate-900">{r.workerName}</h2>
          <p className="text-xs text-slate-500">
            {formatDateVN(r.workDate)} · {SHIFT_LABELS[r.shift] ?? r.shift} · {r.projectCode}
            {r.dsrReportNo ? ` · ${r.dsrReportNo}` : ""}
          </p>
        </div>
      )}
      renderDrawer={(r) => (
        <dl className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 text-xs">
          <div>
            <dt className="text-slate-500">Số công</dt>
            <dd className="text-sm font-bold text-slate-900">{r.workUnits} công</dd>
          </div>
          <div>
            <dt className="text-slate-500">Tăng ca</dt>
            <dd className="font-medium text-slate-800">{r.overtimeHours} giờ</dd>
          </div>
          <div>
            <dt className="text-slate-500">Phụ cấp công trình</dt>
            <dd className="font-medium text-slate-800">{formatVnd(r.siteAllowanceAmount)}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Lương tính</dt>
            <dd className="font-bold text-emerald-700">{formatVnd(r.computedLaborCost)}</dd>
          </div>
          <div className="col-span-2">
            <dt className="text-slate-500">Ghi chú phân công</dt>
            <dd className="font-medium text-slate-800">{r.note || "—"}</dd>
          </div>
          <div className="col-span-2">
            <dt className="text-slate-500">Người duyệt</dt>
            <dd className="font-medium text-slate-800">{r.approvedBy || "—"}</dd>
          </div>
        </dl>
      )}
    />
  );
}
