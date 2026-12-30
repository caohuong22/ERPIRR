"use client";

import { type FormEvent, useEffect, useState, useTransition } from "react";
import { PlusCircle, X } from "lucide-react";
import { createDailySiteReportAction } from "@/app/actions";
import { calculateLaborDayCost } from "@/lib/domain/irrigation-math";
import { formatVnd } from "@/lib/format";
import { uploadReceiptFile } from "@/lib/upload-client";

interface DsrFormProps {
  projects: Array<{ id: string; code: string; name: string }>;
  tasks: Array<{ id: string; projectId: string; title: string; uom: string }>;
  zones: Array<{ id: string; projectId: string; zoneCode: string; zoneName: string }>;
  workItems: Array<{ id: string; code: string; name: string; uom: string }>;
  workers: Array<{
    id: string;
    code: string;
    fullName: string;
    workerType: string;
    dailyWageRate: number;
    monthlyBaseSalary: number;
    defaultSiteAllowance: number;
  }>;
  defaultProjectId?: string;
}

type Shift = "FULL_DAY" | "MORNING" | "AFTERNOON";
type WorkStatus = "IN_PROGRESS" | "READY_FOR_WIR" | "BLOCKED";

interface WorkLogRow {
  key: string;
  taskId: string;
  zoneId: string;
  workItemId: string;
  workTitle: string;
  qtyDoneToday: string;
  uom: string;
  workStatus: WorkStatus;
  notes: string;
}

interface WorkerRow {
  key: string;
  workerId: string;
  shift: Shift;
  workUnits: "0.5" | "1";
  overtimeHours: string;
  siteAllowanceAmount: string;
  note: string;
}

interface EquipmentRow {
  key: string;
  name: string;
  hours: string;
  qty: string;
  note: string;
}

const SHIFT_LABELS: Record<Shift, string> = {
  FULL_DAY: "Cả ngày (1 công)",
  MORNING: "Ca sáng (0.5 công)",
  AFTERNOON: "Ca chiều (0.5 công)",
};

function todayLocalISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function newKey(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function blankWorkLog(): WorkLogRow {
  return {
    key: newKey(),
    taskId: "",
    zoneId: "",
    workItemId: "",
    workTitle: "",
    qtyDoneToday: "",
    uom: "bộ",
    workStatus: "IN_PROGRESS",
    notes: "",
  };
}

export function DsrForm(props: DsrFormProps) {
  const initialProject = props.defaultProjectId ?? props.projects[0]?.id ?? "";
  const [projectId, setProjectId] = useState(initialProject);
  const [reportDate, setReportDate] = useState("");
  const [workLogs, setWorkLogs] = useState<WorkLogRow[]>([blankWorkLog()]);
  const [workerRows, setWorkerRows] = useState<WorkerRow[]>(() => {
    const first = props.workers[0];
    return [
      {
        key: newKey(),
        workerId: first?.id ?? "",
        shift: "FULL_DAY",
        workUnits: "1",
        overtimeHours: "0",
        siteAllowanceAmount: String(first?.defaultSiteAllowance ?? 0),
        note: "",
      },
    ];
  });
  const [equipmentRows, setEquipmentRows] = useState<EquipmentRow[]>([]);
  const [photosBefore, setPhotosBefore] = useState<string[]>([]);
  const [photosAfter, setPhotosAfter] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    setReportDate(todayLocalISO());
  }, []);

  const projectTasks = props.tasks.filter((t) => t.projectId === projectId);
  const projectZones = props.zones.filter((z) => z.projectId === projectId);

  function updateWorkLog(key: string, patch: Partial<WorkLogRow>) {
    setWorkLogs((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  function updateWorkerRow(key: string, patch: Partial<WorkerRow>) {
    setWorkerRows((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  function handleProjectChange(nextProjectId: string) {
    setProjectId(nextProjectId);
    setWorkLogs((rows) => rows.map((r) => ({ ...r, taskId: "", zoneId: "" })));
  }

  function addWorkerRow() {
    const used = new Set(workerRows.map((r) => r.workerId));
    const next = props.workers.find((w) => !used.has(w.id)) ?? props.workers[0];
    setWorkerRows((rows) => [
      ...rows,
      {
        key: newKey(),
        workerId: next?.id ?? "",
        shift: "FULL_DAY",
        workUnits: "1",
        overtimeHours: "0",
        siteAllowanceAmount: String(next?.defaultSiteAllowance ?? 0),
        note: "",
      },
    ]);
  }

  function addWholeTeam() {
    setWorkerRows((current) => {
      const used = new Set(current.map((r) => r.workerId));
      const additions: WorkerRow[] = props.workers
        .filter((w) => !used.has(w.id))
        .map((w) => ({
          key: newKey(),
          workerId: w.id,
          shift: "FULL_DAY",
          workUnits: "1",
          overtimeHours: "0",
          siteAllowanceAmount: String(w.defaultSiteAllowance ?? 0),
          note: "",
        }));
      return additions.length > 0 ? [...current.filter((r) => r.workerId), ...additions] : current;
    });
  }

  function workerCost(row: WorkerRow): number {
    const worker = props.workers.find((w) => w.id === row.workerId);
    if (!worker) return 0;
    const units = row.shift === "FULL_DAY" ? Number(row.workUnits) || 1 : 0.5;
    return calculateLaborDayCost({
      workerType: worker.workerType,
      monthlyBaseSalary: worker.monthlyBaseSalary,
      dailyWageRate: worker.dailyWageRate,
      workUnits: units,
      overtimeHours: Number(row.overtimeHours) || 0,
      siteAllowanceAmount: Number(row.siteAllowanceAmount) || 0,
    });
  }

  const totalLaborPreview = workerRows.reduce((sum, row) => sum + workerCost(row), 0);
  const uniqueWorkersPreview = new Set(workerRows.map((r) => r.workerId).filter(Boolean)).size;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccessMsg(null);

    const form = event.currentTarget;
    const fd = new FormData(form);
    fd.set(
      "workLogsJson",
      JSON.stringify(
        workLogs.map((row) => ({
          taskId: row.taskId || undefined,
          zoneId: row.zoneId || undefined,
          workItemId: row.workItemId || undefined,
          workTitle: row.workTitle,
          qtyDoneToday: row.qtyDoneToday,
          uom: row.uom,
          workStatus: row.workStatus,
          notes: row.notes || undefined,
        }))
      )
    );
    fd.set(
      "equipmentUsageJson",
      JSON.stringify(
        equipmentRows
          .filter((r) => r.name.trim())
          .map((r) => ({
            name: r.name.trim(),
            hours: r.hours ? Number(r.hours) : undefined,
            qty: r.qty ? Number(r.qty) : undefined,
            note: r.note.trim() || undefined,
          }))
      )
    );
    fd.set("photosBeforeJson", JSON.stringify(photosBefore));
    fd.set("photosAfterJson", JSON.stringify(photosAfter));
    fd.set(
      "workersJson",
      JSON.stringify(
        workerRows.map((row) => ({
          workerId: row.workerId,
          shift: row.shift,
          workUnits: row.shift === "FULL_DAY" ? row.workUnits : "0.5",
          overtimeHours: row.overtimeHours || 0,
          siteAllowanceAmount: row.siteAllowanceAmount || 0,
          note: row.note || undefined,
        }))
      )
    );

    startTransition(async () => {
      const res = await createDailySiteReportAction(fd);
      if (!res.ok) {
        setError(res.error ?? "Không thể lưu báo cáo ngày");
      } else {
        setSuccessMsg(
          `Đã lưu DSR: ${workLogs.length} dòng công tác, ${workerRows.length} lượt chấm công (${uniqueWorkersPreview} thợ) — tự động cập nhật WBS, lương & chi phí dự án!`
        );
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="mb-4 flex items-center gap-2">
        <PlusCircle className="h-5 w-5 text-emerald-600" />
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Nhập Báo cáo Thi công Hàng ngày (DSR) — nhiều công tác, nhiều thợ &amp; ca làm việc
          </h2>
          <p className="text-xs text-slate-500">
            Chấm công ca sáng / chiều / cả ngày, tăng ca, chấm hộ cả tổ đội; tự động cộng dồn tiến độ WBS, lương dự án và P&amp;L thực tế.
          </p>
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">{error}</div>
      )}
      {successMsg && (
        <div className="mb-4 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
          {successMsg}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium text-slate-700">Dự án *</label>
          <select
            name="projectId"
            value={projectId}
            onChange={(e) => handleProjectChange(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            {props.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} — {p.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Ngày báo cáo *</label>
          <input
            name="reportDate"
            type="date"
            value={reportDate}
            onChange={(e) => setReportDate(e.target.value)}
            required
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Thời tiết sáng</label>
            <select name="weatherAm" defaultValue="SUNNY" className="w-full rounded-lg border border-slate-300 px-2 py-2 text-xs">
              <option value="SUNNY">Nắng</option>
              <option value="CLOUDY">Râm</option>
              <option value="RAIN">Mưa</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Thời tiết chiều</label>
            <select name="weatherPm" defaultValue="SUNNY" className="w-full rounded-lg border border-slate-300 px-2 py-2 text-xs">
              <option value="SUNNY">Nắng</option>
              <option value="CLOUDY">Râm</option>
              <option value="RAIN">Mưa</option>
            </select>
          </div>
        </div>
      </div>

      {/* Work logs */}
      <div className="mt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Công tác thi công trong ngày ({workLogs.length} dòng)
            </h3>
            <p className="text-xs text-slate-500">Mỗi dòng là một hạng mục/khối lượng; gắn WBS để tự cộng tiến độ.</p>
          </div>
          <button
            type="button"
            onClick={() => setWorkLogs((rows) => [...rows, blankWorkLog()])}
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
          >
            <PlusCircle className="h-3.5 w-3.5" />
            Thêm công tác
          </button>
        </div>

        <div className="mt-2.5 space-y-3">
          {workLogs.map((row, index) => (
            <div key={row.key} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  Công tác #{index + 1}
                </span>
                {workLogs.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setWorkLogs((rows) => rows.filter((r) => r.key !== row.key))}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <X className="h-3 w-3" /> Xóa dòng
                  </button>
                )}
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
                <div className="lg:col-span-2">
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">Hạng mục WBS</label>
                  <select
                    value={row.taskId}
                    onChange={(e) => updateWorkLog(row.key, { taskId: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                  >
                    <option value="">-- Không gắn WBS --</option>
                    {projectTasks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title} ({t.uom})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">Zone tưới</label>
                  <select
                    value={row.zoneId}
                    onChange={(e) => updateWorkLog(row.key, { zoneId: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                  >
                    <option value="">Chung dự án</option>
                    {projectZones.map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.zoneCode} — {z.zoneName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">Thư viện công tác</label>
                  <select
                    value={row.workItemId}
                    onChange={(e) => {
                      const wi = props.workItems.find((w) => w.id === e.target.value);
                      updateWorkLog(row.key, {
                        workItemId: e.target.value,
                        ...(wi ? { workTitle: wi.name, uom: wi.uom } : {}),
                      });
                    }}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                  >
                    <option value="">-- Tùy chọn --</option>
                    {props.workItems.map((wi) => (
                      <option key={wi.id} value={wi.id}>
                        {wi.code} — {wi.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">Khối lượng *</label>
                  <input
                    type="number"
                    step="any"
                    min="0.1"
                    required
                    value={row.qtyDoneToday}
                    onChange={(e) => updateWorkLog(row.key, { qtyDoneToday: e.target.value })}
                    placeholder="VD: 28"
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">ĐVT *</label>
                  <select
                    value={row.uom}
                    onChange={(e) => updateWorkLog(row.key, { uom: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                  >
                    <option value="m">m</option>
                    <option value="bộ">bộ</option>
                    <option value="cụm">cụm</option>
                    <option value="tuyến">tuyến</option>
                    <option value="cái">cái</option>
                  </select>
                </div>
                <div className="sm:col-span-2 lg:col-span-4">
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">Nội dung công tác *</label>
                  <input
                    type="text"
                    required
                    value={row.workTitle}
                    onChange={(e) => updateWorkLog(row.key, { workTitle: e.target.value })}
                    placeholder="VD: Lắp 28 đầu tưới Spray 1804 + thử áp tuyến nhánh Z01"
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">Trạng thái</label>
                  <select
                    value={row.workStatus}
                    onChange={(e) => updateWorkLog(row.key, { workStatus: e.target.value as WorkStatus })}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                  >
                    <option value="IN_PROGRESS">Đang làm</option>
                    <option value="READY_FOR_WIR">Xong — Chờ WIR</option>
                    <option value="BLOCKED">Vướng mặt bằng</option>
                  </select>
                </div>
                <div className="sm:col-span-2 lg:col-span-6">
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">Ghi chú công tác</label>
                  <input
                    type="text"
                    value={row.notes}
                    onChange={(e) => updateWorkLog(row.key, { notes: e.target.value })}
                    placeholder="Ghi chú kỹ thuật / vị trí (tùy chọn)"
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Worker timesheets */}
      <div className="mt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Chấm công nhân sự ({workerRows.length} lượt · {uniqueWorkersPreview} thợ)
            </h3>
            <p className="text-xs text-slate-500">
              Ca sáng/chiều tự tính 0.5 công; có thể thêm 2 dòng cho cùng 1 thợ (sáng + chiều). Nút “Thêm cả tổ” chấm hộ toàn bộ thợ đang hoạt động.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={addWholeTeam}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              Thêm cả tổ
            </button>
            <button
              type="button"
              onClick={addWorkerRow}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              Thêm thợ
            </button>
          </div>
        </div>

        <div className="mt-2.5 space-y-2.5">
          {workerRows.map((row, index) => {
            const cost = workerCost(row);
            return (
              <div key={row.key} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-12">
                  <div className="lg:col-span-4">
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">Thợ #{index + 1} *</label>
                    <select
                      value={row.workerId}
                      required
                      onChange={(e) => {
                        const w = props.workers.find((x) => x.id === e.target.value);
                        updateWorkerRow(row.key, {
                          workerId: e.target.value,
                          ...(w ? { siteAllowanceAmount: String(w.defaultSiteAllowance ?? 0) } : {}),
                        });
                      }}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                    >
                      {props.workers.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.code} — {w.fullName} (
                          {w.workerType === "INTERNAL_TECH" ? "Nội bộ" : "Công nhật"})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="lg:col-span-3">
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">Ca làm việc</label>
                    <select
                      value={row.shift}
                      onChange={(e) => {
                        const shift = e.target.value as Shift;
                        updateWorkerRow(row.key, {
                          shift,
                          workUnits: shift === "FULL_DAY" ? "1" : "0.5",
                        });
                      }}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                    >
                      <option value="FULL_DAY">{SHIFT_LABELS.FULL_DAY}</option>
                      <option value="MORNING">{SHIFT_LABELS.MORNING}</option>
                      <option value="AFTERNOON">{SHIFT_LABELS.AFTERNOON}</option>
                    </select>
                  </div>
                  <div className="lg:col-span-2">
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">Số công</label>
                    <input
                      type="number"
                      step="any"
                      min="0.5"
                      max="1"
                      disabled={row.shift !== "FULL_DAY"}
                      value={row.shift === "FULL_DAY" ? row.workUnits : "0.5"}
                      onChange={(e) => updateWorkerRow(row.key, { workUnits: e.target.value === "0.5" ? "0.5" : "1" })}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs disabled:bg-slate-100"
                    />
                  </div>
                  <div className="lg:col-span-1">
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">OT (h)</label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      max="12"
                      value={row.overtimeHours}
                      onChange={(e) => updateWorkerRow(row.key, { overtimeHours: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                    />
                  </div>
                  <div className="lg:col-span-2">
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">Phụ cấp (đ)</label>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      value={row.siteAllowanceAmount}
                      onChange={(e) => updateWorkerRow(row.key, { siteAllowanceAmount: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                    />
                  </div>
                  <div className="flex items-end justify-between gap-2 lg:col-span-12">
                    <input
                      type="text"
                      value={row.note}
                      onChange={(e) => updateWorkerRow(row.key, { note: e.target.value })}
                      placeholder="Ghi chú phân công (tùy chọn)"
                      className="w-full max-w-md rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                    />
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-semibold text-emerald-700">
                        Lương tạm tính: {formatVnd(cost)}
                      </span>
                      {workerRows.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setWorkerRows((rows) => rows.filter((r) => r.key !== row.key))}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <X className="h-3 w-3" /> Xóa
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Ca máy & ảnh hiện trường trước/sau */}
      <div className="mt-5 grid gap-4 rounded-lg border border-slate-200 bg-slate-50/60 p-4 lg:grid-cols-2">
        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Ca máy thi công hôm nay
              </h3>
              <p className="text-[11px] text-slate-500">Máy đào, máy hàn nhiệt, xe cẩu… (phục vụ căn cứ nghiệm thu / thanh toán)</p>
            </div>
            <button
              type="button"
              onClick={() =>
                setEquipmentRows((rows) => [
                  ...rows,
                  { key: newKey(), name: "", hours: "", qty: "", note: "" },
                ])
              }
              className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
            >
              + Ca máy
            </button>
          </div>
          <div className="space-y-2">
            {equipmentRows.length === 0 && (
              <p className="text-[11px] text-slate-500">Chưa khai báo ca máy.</p>
            )}
            {equipmentRows.map((row) => (
              <div key={row.key} className="grid grid-cols-12 gap-1.5 rounded-lg border border-slate-200 bg-white p-2 text-xs">
                <input
                  value={row.name}
                  onChange={(e) =>
                    setEquipmentRows((rows) =>
                      rows.map((r) => (r.key === row.key ? { ...r, name: e.target.value } : r))
                    )
                  }
                  placeholder="Tên máy *"
                  className="col-span-5 rounded border border-slate-300 px-2 py-1"
                />
                <input
                  value={row.hours}
                  onChange={(e) =>
                    setEquipmentRows((rows) =>
                      rows.map((r) => (r.key === row.key ? { ...r, hours: e.target.value } : r))
                    )
                  }
                  type="number"
                  min="0"
                  step="0.5"
                  placeholder="Giờ"
                  className="col-span-2 rounded border border-slate-300 px-2 py-1"
                />
                <input
                  value={row.qty}
                  onChange={(e) =>
                    setEquipmentRows((rows) =>
                      rows.map((r) => (r.key === row.key ? { ...r, qty: e.target.value } : r))
                    )
                  }
                  type="number"
                  min="0"
                  step="1"
                  placeholder="Ca/SL"
                  className="col-span-2 rounded border border-slate-300 px-2 py-1"
                />
                <input
                  value={row.note}
                  onChange={(e) =>
                    setEquipmentRows((rows) =>
                      rows.map((r) => (r.key === row.key ? { ...r, note: e.target.value } : r))
                    )
                  }
                  placeholder="Ghi chú"
                  className="col-span-2 rounded border border-slate-300 px-2 py-1"
                />
                <button
                  type="button"
                  onClick={() => setEquipmentRows((rows) => rows.filter((r) => r.key !== row.key))}
                  className="col-span-1 rounded text-rose-600 hover:bg-rose-50"
                  title="Xoá dòng"
                >
                  <X className="mx-auto h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
            Ảnh hiện trường (trước / sau thi công)
          </h3>
          {(
            [
              ["TRƯỚC", photosBefore, setPhotosBefore],
              ["SAU", photosAfter, setPhotosAfter],
            ] as const
          ).map(([label, paths, setter]) => (
            <div key={label} className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs">
              <label className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-700">Ảnh {label} ({paths.length}/5)</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="max-w-[190px] text-[11px]"
                  onChange={async (e) => {
                    const files = Array.from(e.target.files ?? []).slice(0, 5 - paths.length);
                    e.target.value = "";
                    if (files.length === 0) return;
                    const uploaded: string[] = [];
                    for (const file of files) {
                      const res = await uploadReceiptFile(file, "dsr");
                      if (res.ok) uploaded.push(res.path);
                      else setError(res.error);
                    }
                    if (uploaded.length > 0) setter((prev) => [...prev, ...uploaded].slice(0, 5));
                  }}
                />
              </label>
              {paths.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {paths.map((path, idx) => (
                    <span key={path} className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px]">
                      <a href={`/api/files/${path}`} target="_blank" rel="noreferrer" className="text-sky-700 underline">
                        {label} #{idx + 1}
                      </a>
                      <button
                        type="button"
                        onClick={() => setter((prev) => prev.filter((p) => p !== path))}
                        className="text-rose-600"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Expense + issues */}
      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Chi phí hiện trường (nếu có)</label>
          <select name="expenseCategory" defaultValue="EQUIPMENT_RENTAL" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="EQUIPMENT_RENTAL">Thuê ca máy đào / hàn</option>
            <option value="LOCAL_PURCHASE">Mua vặt tại công trình</option>
            <option value="FUEL">Xăng xe / Vận chuyển</option>
            <option value="TRAVEL">Đi lại / Ăn ở tỉnh</option>
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Số tiền chi (VNĐ)</label>
          <input
            name="expenseAmount"
            type="number"
            step="1"
            min="0"
            defaultValue="0"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium text-slate-700">Nội dung chi phí (nếu có chi)</label>
          <input
            name="expenseDescription"
            placeholder="VD: Thuê máy hàn nhiệt 1 ngày"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div className="sm:col-span-2 lg:col-span-4">
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Vướng mắc mặt bằng / Ghi chú sự cố (nếu có)
          </label>
          <textarea
            name="issuesBlockers"
            rows={2}
            placeholder="VD: Khu vực cổng phụ tổng thầu đang đổ bê tông, dời thi công sang ngày hôm sau"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-600">
          Dự kiến lương ngày:{" "}
          <strong className="text-emerald-700">{formatVnd(totalLaborPreview)}</strong> cho{" "}
          {workerRows.length} lượt chấm công ({uniqueWorkersPreview} thợ)
        </p>
        <button
          type="submit"
          disabled={isPending}
          className="rounded-lg bg-emerald-600 px-5 py-2 text-sm font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-60"
        >
          {isPending ? "Đang ghi nhận..." : "Lưu Báo cáo Ngày & Đẩy Chi phí"}
        </button>
      </div>
    </form>
  );
}
