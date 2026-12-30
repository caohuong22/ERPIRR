"use client";

import { useFormStatus } from "react-dom";

function PendingSubmitButton({ label, className }: { label: string; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={className}>
      {pending ? "..." : label}
    </button>
  );
}

export function VoidActionForm({
  action,
  fields,
  label,
  className,
}: {
  action: (formData: FormData) => Promise<void>;
  fields: Record<string, string>;
  label: string;
  className?: string;
}) {
  return (
    <form action={action} onClick={(event) => event.stopPropagation()} className="inline-flex">
      {Object.entries(fields).map(([key, value]) => (
        <input key={key} type="hidden" name={key} value={value} />
      ))}
      <PendingSubmitButton label={label} className={className} />
    </form>
  );
}
