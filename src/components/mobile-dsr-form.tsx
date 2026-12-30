"use client";

import { type FormEvent, useEffect, useState } from "react";
import { FileText, HardHat, PlusCircle, X } from "lucide-react";
import { createDailySiteReportAction } from "@/app/actions";
import { calculateLaborDayCost } from "@/lib/domain/irrigation-math";
import { formatVnd } from "@/lib/format";
import { enqueueOutbox, newClientId, registerOutboxBackgroundSync } from "@/lib/offline-queue";
import { uploadReceiptFile } from "@/lib/upload-client";
import { getGpsOnce, watermarkImageFile } from "@/lib/watermark";

interface MobileDsrFormProps {
  projects: { id: string; code: string; name: string }[];
  workers: {
    id: string;
    code: string;
    fullName: string;
    workerType: string;
    dailyWageRate: number;
    monthlyBaseSalary: number;
    defaultSiteAllowance: number;
  }[];
  workItems: { id: string; code: string; name: string; uom: string }[];
  defaultProjectId?: string;
}

type Shift = "FULL_DAY" | "MORNING" | "AFTERNOON";

interface WorkerLine {
  key: string;
  workerId: string;
  shift: Shift;
  overtimeHours: string;
  siteAllowanceAmount: string;
}

function todayLocalISO(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function newKey(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function MobileDsrForm({
  projects,
  workers,
  workItems,
  defaultProjectId,
}: MobileDsrFormProps) {
  const initialProject =
    defaultProjectId && projects.some((p) => p.id === defaultProjectId)
      ? defaultProjectId
      : projects[0]?.id ?? "";
  const [projectId, setProjectId] = useState(initialProject);
  const [reportDate, setReportDate] = useState("");
  const [workItemId, setWorkItemId] = useState("");
  const [workTitle, setWorkTitle] = useState("");
  const [qty, setQty] = useState("");
  const [uom, setUom] = useState("bộ");
  const [workStatus, setWorkStatus] = useState<"IN_PROGRESS" | "READY_FOR_WIR" | "BLOCKED">("IN_PROGRESS");
  const [issues, setIssues] = useState("");
  const [lines, setLines] = useState<WorkerLine[]>(() => {
    const first = workers[0];
    return [
      {
        key: newKey(),
        workerId: first?.id ?? "",
        shift: "FULL_DAY",
        overtimeHours: "0",
        siteAllowanceAmount: String(first?.defaultSiteAllowance ?? 0),
      },
    ];
  });
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoInputKey, setPhotoInputKey] = useState(0);
  const [watermark, setWatermark] = useState(true);

  useEffect(() => {
    setReportDate(todayLocalISO());
  }, []);

  function updateLine(key: string, patch: Partial<WorkerLine>) {
    setLines((rows) => rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  function addWorkerLine() {
    const used = new Set(lines.map((l) => l.workerId));
    const next = workers.find((w) => !used.has(w.id)) ?? workers[0];
    setLines((rows) => [
      ...rows,
      {
        key: newKey(),
        workerId: next?.id ?? "",
        shift: "FULL_DAY",
        overtimeHours: "0",
        siteAllowanceAmount: String(next?.defaultSiteAllowance ?? 0),
      },
    ]);
  }

  function addWholeTeam() {
    setLines((current) => {
      const used = new Set(current.map((l) => l.workerId));
      const additions: WorkerLine[] = workers
        .filter((w) => !used.has(w.id))
        .map((w) => ({
          key: newKey(),
          workerId: w.id,
          shift: "FULL_DAY",
          overtimeHours: "0",
          siteAllowanceAmount: String(w.defaultSiteAllowance ?? 0),
        }));
      return additions.length > 0 ? [...current.filter((l) => l.workerId), ...additions] : current;
    });
  }

  function lineCost(line: WorkerLine): number {
    const worker = workers.find((w) => w.id === line.workerId);
    if (!worker) return 0;
    return calculateLaborDayCost({
      workerType: worker.workerType,
      monthlyBaseSalary: worker.monthlyBaseSalary,
      dailyWageRate: worker.dailyWageRate,
      workUnits: line.shift === "FULL_DAY" ? 1 : 0.5,
      overtimeHours: Number(line.overtimeHours) || 0,
      siteAllowanceAmount: Number(line.siteAllowanceAmount) || 0,
    });
  }

  const totalCost = lines.reduce((sum, line) => sum + lineCost(line), 0);
  const uniqueWorkers = new Set(lines.map((l) => l.workerId).filter(Boolean)).size;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    if (!projectId) return setError("Chọn công trình");
    if (workTitle.trim().length < 2) return setError("Nhập nội dung công tác");
    if (!(Number(qty) > 0)) return setError("Khối lượng phải lớn hơn 0");
    if (lines.length === 0) return setError("Cần ít nhất 1 dòng chấm công");
    if (!reportDate) return setError("Chọn ngày báo cáo");

    const clientKey = newClientId();
    const payload: Record<string, string> = {
      projectId,
      reportDate,
      weatherAm: "SUNNY",
      weatherPm: "SUNNY",
      workLogsJson: JSON.stringify([
        {
          workItemId: workItemId || undefined,
          workTitle: workTitle.trim(),
          qtyDoneToday: qty,
          uom,
          workStatus,
        },
      ]),
      workersJson: JSON.stringify(
        lines.map((line) => ({
          workerId: line.workerId,
          shift: line.shift,
          workUnits: line.shift === "FULL_DAY" ? "1" : "0.5",
          overtimeHours: line.overtimeHours || 0,
          siteAllowanceAmount: line.siteAllowanceAmount || 0,
        }))
      ),
      expenseAmount: "0",
      issuesBlockers: issues.trim(),
    };

    let photoToUpload: File | null = photoFile;
    if (photoFile && watermark && photoFile.type.startsWith("image/")) {
      const gps = await getGpsOnce(2500);
      photoToUpload = await watermarkImageFile(photoFile, [
        `ERPIRR · ${new Date().toLocaleString("vi-VN")}`,
        gps ? `GPS: ${gps.lat.toFixed(5)}, ${gps.lng.toFixed(5)}` : "GPS: không có tín hiệu",
      ]);
    }

    const resetForm = () => {
      setWorkTitle("");
      setQty("");
      setIssues("");
      setPhotoFile(null);
      setPhotoInputKey((k) => k + 1);
    };

    const queueOffline = async () => {
      await enqueueOutbox({
        id: clientKey,
        kind: "DSR",
        payload,
        file: photoToUpload,
        fileName: photoToUpload?.name ?? null,
        fileType: photoToUpload?.type ?? null,
        originalFile: photoToUpload !== photoFile ? photoFile : null,
        originalFileName: photoFile?.name ?? null,
        originalFileType: photoFile?.type ?? null,
      });
      registerOutboxBackgroundSync();
      setSuccess("Đang ngoại tuyến — nhật ký đã lưu vào hàng đợi và sẽ tự gửi khi có mạng (giữ cả ảnh gốc).");
      resetForm();
    };

    setPending(true);
    try {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        await queueOffline();
        return;
      }
      const fd = new FormData();
      for (const [key, value] of Object.entries(payload)) fd.set(key, value);
      fd.set("idempotencyKey", clientKey);
      if (photoToUpload) {
        const uploaded = await uploadReceiptFile(photoToUpload, "dsr");
        if (!uploaded.ok) {
          if (uploaded.networkError) {
            await queueOffline();
            return;
          }
          setError(uploaded.error);
          return;
        }
        fd.set("photosJson", JSON.stringify([uploaded.path]));
      }
      try {
        const res = await createDailySiteReportAction(fd);
        if (!res.ok) {
          setError(res.error ?? "Không lưu được báo cáo ngày");
          return;
        }
        setSuccess(`Đã gửi DSR: ${workTitle.trim()} — ${qty} ${uom}, ${lines.length} lượt chấm công (${uniqueWorkers} thợ).`);
        resetForm();
      } catch {
        await queueOffline();
      }
    } finally {
      setPending(false);
    }
  }

  if (projects.length === 0 || workers.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-slate-200 bg-white p-4 text-xs text-slate-500">
        Chưa có dự án hoặc nhân công đang hoạt động.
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

      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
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
          <label className="mb-1 block text-xs font-semibold text-slate-700">Ngày báo cáo *</label>
          <input
            type="date"
            value={reportDate}
            onChange={(event) => setReportDate(event.target.value)}
            required
            className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">Thư viện công tác</label>
          <select
            value={workItemId}
            onChange={(event) => {
              const id = event.target.value;
              setWorkItemId(id);
              const wi = workItems.find((w) => w.id === id);
              if (wi) {
                setWorkTitle(wi.name);
                setUom(wi.uom);
              }
            }}
            className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
          >
            <option value="">-- Chọn nhanh đầu việc mẫu --</option>
            {workItems.map((wi) => (
              <option key={wi.id} value={wi.id}>
                {wi.code} — {wi.name} ({wi.uom})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">Nội dung công tác *</label>
          <input
            type="text"
            value={workTitle}
            onChange={(event) => setWorkTitle(event.target.value)}
            placeholder="VD: Lắp 28 đầu tưới Spray 1804"
            className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
          />
        </div>
        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Khối lượng *</label>
            <input
              type="number"
              inputMode="decimal"
              step="any"
              min="0.1"
              value={qty}
              onChange={(event) => setQty(event.target.value)}
              placeholder="28"
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">ĐVT</label>
            <select
              value={uom}
              onChange={(event) => setUom(event.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
            >
              <option value="m">m</option>
              <option value="bộ">bộ</option>
              <option value="cụm">cụm</option>
              <option value="tuyến">tuyến</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Trạng thái</label>
            <select
              value={workStatus}
              onChange={(event) => setWorkStatus(event.target.value as typeof workStatus)}
              className="w-full rounded-xl border border-slate-300 px-2 py-2.5 text-xs"
            >
              <option value="IN_PROGRESS">Đang làm</option>
              <option value="READY_FOR_WIR">Chờ WIR</option>
              <option value="BLOCKED">Vướng MB</option>
            </select>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-xs font-bold text-slate-900">
              Chấm công ({lines.length} lượt · {uniqueWorkers} thợ)
            </h2>
            <p className="text-[10px] text-slate-500">Ca sáng/chiều = 0.5 công; có thể thêm cả tổ.</p>
          </div>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={addWholeTeam}
              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700"
            >
              Cả tổ
            </button>
            <button
              type="button"
              onClick={addWorkerLine}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700"
            >
              <PlusCircle className="h-3 w-3" /> Thêm
            </button>
          </div>
        </div>

        <div className="mt-2.5 space-y-2.5">
          {lines.map((line, index) => (
            <div key={line.key} className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase text-slate-500">Thợ #{index + 1}</span>
                {lines.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setLines((rows) => rows.filter((r) => r.key !== line.key))}
                    className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-500 hover:text-rose-600"
                  >
                    <X className="h-3 w-3" /> Xóa
                  </button>
                )}
              </div>
              <select
                value={line.workerId}
                onChange={(event) => {
                  const w = workers.find((x) => x.id === event.target.value);
                  updateLine(line.key, {
                    workerId: event.target.value,
                    ...(w ? { siteAllowanceAmount: String(w.defaultSiteAllowance ?? 0) } : {}),
                  });
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
              >
                {workers.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.code} — {w.fullName}
                  </option>
                ))}
              </select>
              <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                <select
                  value={line.shift}
                  onChange={(event) => updateLine(line.key, { shift: event.target.value as Shift })}
                  className="rounded-lg border border-slate-300 px-2 py-1.5 text-[11px]"
                >
                  <option value="FULL_DAY">Cả ngày</option>
                  <option value="MORNING">Sáng</option>
                  <option value="AFTERNOON">Chiều</option>
                </select>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={line.overtimeHours}
                  onChange={(event) => updateLine(line.key, { overtimeHours: event.target.value })}
                  placeholder="OT (h)"
                  className="rounded-lg border border-slate-300 px-2 py-1.5 text-[11px]"
                />
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={line.siteAllowanceAmount}
                  onChange={(event) => updateLine(line.key, { siteAllowanceAmount: event.target.value })}
                  placeholder="Phụ cấp"
                  className="rounded-lg border border-slate-300 px-2 py-1.5 text-[11px]"
                />
              </div>
              <p className="mt-1 text-right text-[10px] font-semibold text-emerald-700">
                Lương tạm tính: {formatVnd(lineCost(line))}
              </p>
            </div>
          ))}
        </div>
        <p className="mt-2 text-right text-xs font-semibold text-slate-700">
          Tổng lương tạm tính: <span className="text-emerald-700">{formatVnd(totalCost)}</span>
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <label className="mb-1 block text-xs font-semibold text-slate-700">Ảnh hiện trường (tùy chọn)</label>
        <label
          htmlFor="mobile-dsr-photo"
          className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-xs text-slate-600"
        >
          <span className="inline-flex items-center gap-1.5">
            <FileText className="h-4 w-4 text-emerald-600" />
            {photoFile ? `${photoFile.name} (${Math.round(photoFile.size / 1024)} KB)` : "Chụp ảnh hiện trường / chọn ảnh hoặc PDF"}
          </span>
          {photoFile && (
            <button
              type="button"
              onClick={(event) => {
                event.preventDefault();
                setPhotoFile(null);
                setPhotoInputKey((k) => k + 1);
              }}
              className="text-[11px] font-semibold text-rose-600"
            >
              Bỏ chọn
            </button>
          )}
        </label>
        <input
          key={photoInputKey}
          id="mobile-dsr-photo"
          type="file"
          accept="image/*,application/pdf"
          capture="environment"
          onChange={(event) => setPhotoFile(event.target.files?.[0] ?? null)}
          className="sr-only"
        />
        {photoFile && photoFile.type.startsWith("image/") && (
          <label className="mt-1.5 flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-600">
            <input
              type="checkbox"
              checked={watermark}
              onChange={(event) => setWatermark(event.target.checked)}
              className="h-3.5 w-3.5 accent-emerald-600"
            />
            Đóng dấu thời gian &amp; GPS lên ảnh hiện trường
          </label>
        )}
        <label className="mb-1 mt-3 block text-xs font-semibold text-slate-700">Vướng mắc / ghi chú sự cố</label>
        <textarea
          value={issues}
          onChange={(event) => setIssues(event.target.value)}
          rows={2}
          placeholder="VD: Mưa lớn chiều 15h30, tạm ngưng lắp tủ điều khiển"
          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
        />
      </div>

      <button
        type="submit"
        disabled={pending}
        className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-60"
      >
        <HardHat className="h-4 w-4" />
        {pending ? "Đang gửi báo cáo..." : "Gửi báo cáo ngày (DSR)"}
      </button>
    </form>
  );
}
