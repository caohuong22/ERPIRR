"use client";

import { useState, useTransition } from "react";

type ActionResult = { ok: boolean; error?: string };

export function InlineActionButton({
  action,
  fields,
  label,
  className,
}: {
  action: (fd: FormData) => Promise<ActionResult>;
  fields: Record<string, string>;
  label: string;
  className?: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(formData: FormData) {
    setError(null);
    startTransition(async () => {
      const res = await action(formData);
      if (!res.ok) setError(res.error ?? "Có lỗi xảy ra");
    });
  }

  return (
    <form action={handleSubmit} className="inline-block">
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <button
        type="submit"
        disabled={isPending}
        className={
          className ??
          "rounded bg-emerald-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
        }
      >
        {isPending ? "..." : label}
      </button>
      {error && <span className="ml-2 text-[11px] text-rose-600">{error}</span>}
    </form>
  );
}
