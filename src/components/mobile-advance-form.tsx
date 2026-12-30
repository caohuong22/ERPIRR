"use client";

import { type FormEvent, useState } from "react";
import { requestAdvanceAction } from "@/app/wallet-actions";
import { formatVnd } from "@/lib/format";

export function MobileAdvanceForm({
  projects,
  advanceLimit,
}: {
  projects: { id: string; code: string; name: string }[];
  advanceLimit: number;
}) {
  const [projectId, setProjectId] = useState(projects[0]?.id ?? "");
  const [amount, setAmount] = useState("");
  const [purpose, setPurpose] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    if (!projectId) return setError("Chọn công trình");
    if (!(Number(amount) > 0)) return setError("Số tiền phải lớn hơn 0");
    if (advanceLimit > 0 && Number(amount) > advanceLimit) {
      return setError(`Vượt hạn mức tạm ứng hiện tại (${formatVnd(advanceLimit)})`);
    }
    if (purpose.trim().length < 3) return setError("Nhập mục đích tạm ứng");

    const fd = new FormData();
    fd.set("projectId", projectId);
    fd.set("amount", amount);
    fd.set("purpose", purpose.trim());

    setPending(true);
    try {
      const res = await requestAdvanceAction(fd);
      if (!res.ok) {
        setError(res.error ?? "Không gửi được đề xuất tạm ứng");
        return;
      }
      setSuccess("Đã gửi đề xuất tạm ứng — chờ Giám đốc duyệt và Kế toán giải ngân.");
      setAmount("");
      setPurpose("");
    } finally {
      setPending(false);
    }
  }

  if (projects.length === 0) return null;

  return (
    <form onSubmit={handleSubmit} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
      <div>
        <h2 className="text-sm font-bold text-slate-900">Đề xuất tạm ứng mới</h2>
        <p className="text-[11px] text-slate-500">
          Hạn mức ví: {advanceLimit > 0 ? formatVnd(advanceLimit) : "Không giới hạn"}
        </p>
      </div>
      {error && (
        <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">{error}</p>
      )}
      {success && (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
          {success}
        </p>
      )}
      <select
        value={projectId}
        onChange={(event) => setProjectId(event.target.value)}
        className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
        aria-label="Công trình"
      >
        {projects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.code} — {p.name}
          </option>
        ))}
      </select>
      <input
        type="number"
        inputMode="numeric"
        min="1"
        step="1"
        value={amount}
        onChange={(event) => setAmount(event.target.value)}
        placeholder="Số tiền đề xuất (VNĐ) *"
        className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-semibold"
      />
      <input
        type="text"
        value={purpose}
        onChange={(event) => setPurpose(event.target.value)}
        placeholder="Mục đích tạm ứng (VD: vật tư phụ, đi lại khảo sát...) *"
        className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
      />
      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
      >
        {pending ? "Đang gửi đề xuất..." : "Gửi đề xuất tạm ứng"}
      </button>
    </form>
  );
}
