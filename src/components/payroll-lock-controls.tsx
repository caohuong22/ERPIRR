"use client";

import { type FormEvent, useState, useTransition } from "react";
import {
  lockPayrollPeriodAction,
  unlockPayrollPeriodAction,
} from "@/app/payroll-actions";

export interface PayrollLockItem {
  period: string;
  lockedBy: string;
  lockedAt: string;
  note: string | null;
}

export function PayrollLockControls({
  locks,
  defaultPeriod,
  canLock,
  canUnlock,
}: {
  locks: PayrollLockItem[];
  defaultPeriod: string;
  canLock: boolean;
  canUnlock: boolean;
}) {
  const [period, setPeriod] = useState(defaultPeriod);
  const [note, setNote] = useState("");
  const [message, setMessage] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function handleLock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    const fd = new FormData();
    fd.set("period", period);
    if (note.trim()) fd.set("note", note.trim());
    startTransition(async () => {
      const res = await lockPayrollPeriodAction(fd);
      if (res.ok) {
        setMessage({ tone: "ok", text: res.message ?? `Đã khóa kỳ ${period}` });
        setNote("");
      } else {
        setMessage({ tone: "err", text: res.error ?? "Không khóa được kỳ lương" });
      }
    });
  }

  function handleUnlock(targetPeriod: string) {
    setMessage(null);
    const fd = new FormData();
    fd.set("period", targetPeriod);
    startTransition(async () => {
      const res = await unlockPayrollPeriodAction(fd);
      if (res.ok) setMessage({ tone: "ok", text: res.message ?? `Đã mở khóa kỳ ${targetPeriod}` });
      else setMessage({ tone: "err", text: res.error ?? "Không mở khóa được" });
    });
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Khóa kỳ lương (chặn ghi DSR/chấm công)</h2>
          <p className="text-[11px] text-slate-500">
            Khi khóa tháng YYYY-MM, mọi phiếu DSR/chấm công có ngày trong tháng đó sẽ bị chặn tạo mới cho tới khi Giám đốc mở khóa.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {locks.length === 0 ? (
            <span className="text-[11px] text-slate-400">Chưa có kỳ nào bị khóa</span>
          ) : (
            locks.map((lock) => (
              <span
                key={lock.period}
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-800"
                title={`Khóa bởi ${lock.lockedBy}${lock.note ? ` — ${lock.note}` : ""}`}
              >
                🔒 {lock.period}
                {canUnlock && (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => handleUnlock(lock.period)}
                    className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                  >
                    Mở khóa
                  </button>
                )}
              </span>
            ))
          )}
        </div>
      </div>
      {canLock && (
        <form onSubmit={handleLock} className="mt-3 flex flex-wrap items-end gap-2 text-xs">
          <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-600">
            Tháng khóa
            <input
              type="month"
              value={period}
              onChange={(event) => setPeriod(event.target.value)}
              required
              className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
            />
          </label>
          <label className="flex flex-1 flex-col gap-1 text-[11px] font-medium text-slate-600">
            Ghi chú (tùy chọn)
            <input
              type="text"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="VD: Đã chốt bảng công tháng, gửi kế toán"
              className="w-full min-w-[180px] rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
            />
          </label>
          <button
            type="submit"
            disabled={pending || !period}
            className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
          >
            {pending ? "Đang lưu..." : "Khóa kỳ lương"}
          </button>
        </form>
      )}
      {message && (
        <p
          className={`mt-2 rounded-lg border px-3 py-1.5 text-xs font-medium ${
            message.tone === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-700"
          }`}
        >
          {message.text}
        </p>
      )}
    </div>
  );
}
