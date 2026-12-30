"use client";

import { toggleWorkerActiveAction } from "@/app/workforce-actions";
import { SmartGrid, type SmartGridColumn } from "@/components/smart-grid";
import { VoidActionForm } from "@/components/void-action-form";
import { WorkerEditForm } from "@/components/worker-edit-form";
import { formatCompactVnd, formatNumber, formatVnd } from "@/lib/format";

export const WORKER_TYPE_LABELS: Record<string, string> = {
  INTERNAL_TECH: "Nội bộ",
  DAILY_CASUAL: "Công nhật thời vụ",
};

export const SHIFT_LABELS: Record<string, string> = {
  FULL_DAY: "Cả ngày",
  MORNING: "Ca sáng",
  AFTERNOON: "Ca chiều",
};

export interface WorkerTimesheetRow {
  id: string;
  workDate: string;
  projectCode: string;
  shift: string;
  workUnits: number;
  overtimeHours: number;
  computedLaborCost: number;
  workTitle: string | null;
}

export interface WorkerSettlementRow {
  id: string;
  docNo: string;
  projectCode: string;
  txType: string;
  netPayableAmount: number;
  status: string;
  paidAt: string | null;
}

export interface WorkerGridRow {
  id: string;
  code: string;
  fullName: string;
  phone: string | null;
  workerType: string;
  skillLevel: string;
  isActive: boolean;
  monthlyBaseSalary: number;
  dailyWageRate: number;
  defaultSiteAllowance: number;
  contractNo?: string | null;
  contractType?: string;
  contractStartDate?: string | null;
  contractEndDate?: string | null;
  insuranceSalary?: number;
  dependentCount?: number;
  totalUnits: number;
  totalCost: number;
  timesheetCount: number;
  recentTimesheets: WorkerTimesheetRow[];
  settlements: WorkerSettlementRow[];
}

function formatDateVN(iso: string | null): string {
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

function toWorkerEditData(r: WorkerGridRow) {
  return {
    id: r.id,
    code: r.code,
    fullName: r.fullName,
    workerType: r.workerType,
    skillLevel: r.skillLevel,
    phone: r.phone,
    monthlyBaseSalary: r.monthlyBaseSalary,
    dailyWageRate: r.dailyWageRate,
    defaultSiteAllowance: r.defaultSiteAllowance,
    contractNo: r.contractNo ?? null,
    contractType: r.contractType ?? "INDEFINITE",
    contractStartDate: r.contractStartDate ?? null,
    contractEndDate: r.contractEndDate ?? null,
    insuranceSalary: r.insuranceSalary ?? 0,
    dependentCount: r.dependentCount ?? 0,
  };
}

export function WorkersGrid({
  rows,
  canManageWorkers = false,
}: {
  rows: WorkerGridRow[];
  canManageWorkers?: boolean;
}) {
  const typeOptions = Object.entries(WORKER_TYPE_LABELS).map(([value, label]) => ({ value, label }));
  const levelOptions = Array.from(new Set(rows.map((r) => r.skillLevel))).map((level) => ({
    value: level,
    label: level,
  }));

  const columns: SmartGridColumn<WorkerGridRow>[] = [
    {
      id: "worker",
      header: "Mã & Họ tên",
      value: (r) => `${r.code} ${r.fullName}`,
      cell: (r) => (
        <div>
          <p className="font-mono text-[11px] font-bold text-emerald-700">{r.code}</p>
          <p className="text-xs font-semibold text-slate-900">{r.fullName}</p>
          <p className="text-[11px] text-slate-500">{r.phone ?? "—"}</p>
        </div>
      ),
      exportValue: (r) => `${r.code} — ${r.fullName}`,
      exportHeader: "Mã & Họ tên",
    },
    {
      id: "workerType",
      header: "Nhóm",
      value: (r) => r.workerType,
      groupable: true,
      cell: (r) => (
        <div>
          <p className="text-xs font-medium text-slate-800">{WORKER_TYPE_LABELS[r.workerType] ?? r.workerType}</p>
          <p className="text-[11px] text-slate-500">Bậc: {r.skillLevel}</p>
        </div>
      ),
      exportHeader: "Nhóm nhân công",
      exportValue: (r) => WORKER_TYPE_LABELS[r.workerType] ?? r.workerType,
    },
    {
      id: "pay",
      header: "Đơn giá / Lương",
      value: (r) =>
        r.workerType === "INTERNAL_TECH" ? r.monthlyBaseSalary : r.dailyWageRate,
      numeric: true,
      cell: (r) => (
        <div className="text-xs">
          <p className="font-medium text-slate-800">
            {r.workerType === "INTERNAL_TECH"
              ? `${formatVnd(r.monthlyBaseSalary)}/tháng`
              : `${formatVnd(r.dailyWageRate)}/ngày`}
          </p>
          <p className="text-[11px] text-slate-500">PC: {formatVnd(r.defaultSiteAllowance)}/ngày</p>
        </div>
      ),
      exportHeader: "Đơn giá / Lương",
      exportValue: (r) => Math.round(r.workerType === "INTERNAL_TECH" ? r.monthlyBaseSalary : r.dailyWageRate),
    },
    {
      id: "totalUnits",
      header: "Tổng công",
      value: (r) => r.totalUnits,
      numeric: true,
      cell: (r) => <span className="text-xs font-medium tabular-nums text-slate-800">{formatNumber(r.totalUnits)} công</span>,
      exportValue: (r) => r.totalUnits,
    },
    {
      id: "totalCost",
      header: "Chi phí đã phân bổ",
      value: (r) => r.totalCost,
      numeric: true,
      cell: (r) => (
        <span className="text-xs font-semibold tabular-nums text-emerald-700">{formatCompactVnd(r.totalCost)}</span>
      ),
      exportHeader: "Chi phí đã phân bổ",
      exportValue: (r) => Math.round(r.totalCost),
    },
    {
      id: "isActive",
      header: "Trạng thái",
      value: (r) => (r.isActive ? "ACTIVE" : "INACTIVE"),
      groupable: true,
      cell: (r) => (
        <span
          className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${
            r.isActive
              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
              : "border-slate-200 bg-slate-100 text-slate-500"
          }`}
        >
          {r.isActive ? "Đang hoạt động" : "Tạm ngưng"}
        </span>
      ),
      exportHeader: "Trạng thái",
      exportValue: (r) => (r.isActive ? "Đang hoạt động" : "Tạm ngưng"),
    },
  ];

  return (
    <SmartGrid
      rows={rows}
      columns={columns}
      getRowId={(r) => r.id}
      searchText={(r) => `${r.code} ${r.fullName} ${r.phone ?? ""} ${WORKER_TYPE_LABELS[r.workerType] ?? r.workerType} ${r.skillLevel}`}
      searchPlaceholder="Tìm không dấu: mã, họ tên, SĐT, bậc thợ..."
      filters={[
        { id: "type", label: "Tất cả nhóm", options: typeOptions, value: (r) => r.workerType },
        { id: "level", label: "Tất cả bậc", options: levelOptions, value: (r) => r.skillLevel },
        {
          id: "active",
          label: "Tất cả trạng thái",
          options: [
            { value: "ACTIVE", label: "Đang hoạt động" },
            { value: "INACTIVE", label: "Tạm ngưng" },
          ],
          value: (r) => (r.isActive ? "ACTIVE" : "INACTIVE"),
        },
      ]}
      groups={[
        { id: "workerType", label: "Nhóm nhân công", format: (v) => WORKER_TYPE_LABELS[v] ?? v },
        { id: "isActive", label: "Trạng thái", format: (v) => (v === "ACTIVE" ? "Đang hoạt động" : "Tạm ngưng") },
      ]}
      exportFileName="ERPIRR-Nhan-cong"
      viewModule="WORKFORCE_WORKERS"
      emptyText="Chưa có nhân công phù hợp."
      footerSummary={(filtered) => (
        <span>
          {filtered.length} nhân công · Tổng công:{" "}
          <strong className="text-slate-900">{formatNumber(filtered.reduce((s, r) => s + r.totalUnits, 0))}</strong> · Chi phí:{" "}
          <strong className="text-emerald-700">
            {formatCompactVnd(filtered.reduce((s, r) => s + r.totalCost, 0))}
          </strong>
        </span>
      )}
      rowActions={
        canManageWorkers
          ? (r) => (
              <>
                <WorkerEditForm worker={toWorkerEditData(r)} size="sm" label="Sửa" />
                <VoidActionForm
                  action={toggleWorkerActiveAction}
                  fields={{ workerId: r.id, nextActive: String(!r.isActive) }}
                  label={r.isActive ? "Tạm ngưng" : "Kích hoạt"}
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                    r.isActive
                      ? "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                  }`}
                />
              </>
            )
          : undefined
      }
      renderDrawerTitle={(r) => (
        <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
          <div>
            <p className="font-mono text-[11px] font-bold text-emerald-700">{r.code}</p>
            <h2 className="text-base font-bold text-slate-900">{r.fullName}</h2>
            <p className="text-xs text-slate-500">
              {WORKER_TYPE_LABELS[r.workerType] ?? r.workerType} · Bậc {r.skillLevel} · {r.phone ?? "Chưa có SĐT"}
            </p>
          </div>
          {canManageWorkers && <WorkerEditForm worker={toWorkerEditData(r)} size="sm" />}
        </div>
      )}
      renderDrawer={(r) => (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-slate-200 p-3">
              <p className="text-[11px] text-slate-500">Tổng công đã chấm</p>
              <p className="mt-1 text-sm font-bold text-slate-900">{formatNumber(r.totalUnits)} công</p>
              <p className="text-[11px] text-slate-500">{r.timesheetCount} lượt chấm công</p>
            </div>
            <div className="rounded-xl border border-slate-200 p-3">
              <p className="text-[11px] text-slate-500">Chi phí đã phân bổ</p>
              <p className="mt-1 text-sm font-bold text-emerald-700">{formatVnd(r.totalCost)}</p>
              <p className="text-[11px] text-slate-500">
                {r.workerType === "INTERNAL_TECH"
                  ? `Lương tháng ${formatVnd(r.monthlyBaseSalary)}`
                  : `Công nhật ${formatVnd(r.dailyWageRate)}/ngày`}
              </p>
            </div>
          </div>

          <section>
            <h3 className="font-bold uppercase tracking-wide text-slate-500">Chấm công gần nhất</h3>
            {r.recentTimesheets.length === 0 ? (
              <p className="mt-2 rounded-xl border border-dashed border-slate-200 p-3 text-slate-500">
                Chưa có lượt chấm công nào.
              </p>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {r.recentTimesheets.slice(0, 8).map((t) => (
                  <li key={t.id} className="rounded-lg border border-slate-200 px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800">
                        {formatDateVN(t.workDate)} · {t.projectCode}
                      </span>
                      <span className="font-bold text-emerald-700">{formatCompactVnd(t.computedLaborCost)}</span>
                    </div>
                    <p className="mt-0.5 text-slate-500">
                      {SHIFT_LABELS[t.shift] ?? t.shift} · {t.workUnits} công
                      {t.overtimeHours > 0 ? ` · +${t.overtimeHours}h OT` : ""}
                      {t.workTitle ? ` · ${t.workTitle}` : ""}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <h3 className="font-bold uppercase tracking-wide text-slate-500">Phiếu lương / tạm ứng</h3>
            {r.settlements.length === 0 ? (
              <p className="mt-2 rounded-xl border border-dashed border-slate-200 p-3 text-slate-500">
                Chưa có phiếu tạm ứng/chi lương.
              </p>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {r.settlements.slice(0, 8).map((s) => (
                  <li key={s.id} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2">
                    <span>
                      <strong className="text-slate-800">{s.docNo}</strong> · {s.projectCode} · {s.txType} ·{" "}
                      {formatDateVN(s.paidAt)}
                    </span>
                    <span className="font-bold text-rose-600">{formatVnd(s.netPayableAmount)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    />
  );
}
