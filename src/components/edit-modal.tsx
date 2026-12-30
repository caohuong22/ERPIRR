"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Trash2, X } from "lucide-react";

export interface ModalField {
  name: string;
  label: string;
  type?: "text" | "number" | "textarea" | "select" | "date" | "checkbox" | "password" | "email";
  defaultValue?: string | number | boolean | null | undefined;
  options?: Array<{ value: string; label: string }>;
  required?: boolean;
  min?: number;
  max?: number;
  step?: string | number;
  placeholder?: string;
  fullWidth?: boolean;
  help?: string;
  rows?: number;
}

export interface ModalActionResult {
  ok: boolean;
  error?: string;
  message?: string;
}

const DEFAULT_TRIGGER_CLASS =
  "inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50";

export function ActionButton({
  action,
  fields,
  label,
  confirmText,
  className = DEFAULT_TRIGGER_CLASS,
  pendingLabel = "...",
}: {
  action: (formData: FormData) => Promise<ModalActionResult>;
  fields: Record<string, string>;
  label: string;
  confirmText?: string;
  className?: string;
  pendingLabel?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function handleClick() {
    if (pending) return;
    if (confirmText && !window.confirm(confirmText)) return;
    const fd = new FormData();
    for (const [key, value] of Object.entries(fields)) fd.set(key, value);
    startTransition(async () => {
      const res = await action(fd);
      if (!res.ok) {
        window.alert(res.error ?? "Thao tác thất bại");
        return;
      }
      router.refresh();
    });
  }

  return (
    <button type="button" onClick={handleClick} disabled={pending} className={className}>
      {pending ? pendingLabel : label}
    </button>
  );
}

export function EditModalButton({
  title,
  description,
  action,
  hiddenFields = {},
  fields,
  triggerLabel = "Sửa",
  triggerClassName = DEFAULT_TRIGGER_CLASS,
  triggerTitle,
  submitLabel = "Lưu thay đổi",
  deleteAction,
  deleteFields,
  deleteLabel = "Xoá",
  deleteConfirmText,
  showIcon = true,
  initialOpen = false,
}: {
  title: string;
  description?: string;
  action: (formData: FormData) => Promise<ModalActionResult>;
  hiddenFields?: Record<string, string>;
  fields: ModalField[];
  triggerLabel?: string;
  triggerClassName?: string;
  triggerTitle?: string;
  submitLabel?: string;
  deleteAction?: (formData: FormData) => Promise<ModalActionResult>;
  deleteFields?: Record<string, string>;
  deleteLabel?: string;
  deleteConfirmText?: string;
  showIcon?: boolean;
  initialOpen?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(initialOpen);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function close() {
    if (pending) return;
    setOpen(false);
    setError(null);
  }

  function handleSubmit(formData: FormData) {
    setError(null);
    startTransition(async () => {
      const res = await action(formData);
      if (!res.ok) {
        setError(res.error ?? "Không lưu được thay đổi");
        return;
      }
      setOpen(false);
      router.refresh();
    });
  }

  function handleDelete() {
    if (!deleteAction) return;
    if (deleteConfirmText && !window.confirm(deleteConfirmText)) return;
    setError(null);
    const fd = new FormData();
    for (const [key, value] of Object.entries(deleteFields ?? hiddenFields)) fd.set(key, value);
    startTransition(async () => {
      const res = await deleteAction(fd);
      if (!res.ok) {
        setError(res.error ?? "Không xoá được");
        return;
      }
      setOpen(false);
      router.refresh();
    });
  }

  const modalTitleId = `edit-modal-title-${hiddenFields.id ?? fields[0]?.name ?? "new"}`;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
        className={triggerClassName}
        title={triggerTitle ?? triggerLabel}
      >
        {showIcon && <Pencil className="h-3 w-3" />}
        <span>{triggerLabel}</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[75] flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby={modalTitleId}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) close();
          }}
        >
          <form
            key={title + JSON.stringify(hiddenFields)}
            action={handleSubmit}
            className="my-8 w-full max-w-xl rounded-xl bg-white p-5 shadow-xl"
          >
            {Object.entries(hiddenFields).map(([key, value]) => (
              <input key={key} type="hidden" name={key} value={value} />
            ))}
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 id={modalTitleId} className="text-lg font-bold text-slate-900">
                  {title}
                </h2>
                {description && <p className="mt-0.5 text-xs text-slate-500">{description}</p>}
              </div>
              <button
                type="button"
                onClick={close}
                aria-label="Đóng"
                className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {error && (
              <p className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {error}
              </p>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              {fields.map((field) => {
                const inputId = `${modalTitleId}-${field.name}`;
                const full = field.fullWidth ? "sm:col-span-2" : "";
                if (field.type === "checkbox") {
                  return (
                    <label
                      key={field.name}
                      htmlFor={inputId}
                      className={`flex items-center gap-2 text-xs font-medium text-slate-700 ${full}`}
                    >
                      <input
                        id={inputId}
                        name={field.name}
                        type="checkbox"
                        defaultChecked={Boolean(field.defaultValue)}
                        className="h-4 w-4 rounded border-slate-300"
                      />
                      <span>{field.label}</span>
                    </label>
                  );
                }
                return (
                  <div key={field.name} className={full}>
                    <label htmlFor={inputId} className="mb-1 block text-xs font-medium text-slate-700">
                      {field.label}
                      {field.required ? " *" : ""}
                    </label>
                    {field.type === "select" ? (
                      <select
                        id={inputId}
                        name={field.name}
                        required={field.required}
                        defaultValue={
                          field.defaultValue == null ? "" : String(field.defaultValue)
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                      >
                        {(field.options ?? []).map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    ) : field.type === "textarea" ? (
                      <textarea
                        id={inputId}
                        name={field.name}
                        required={field.required}
                        rows={field.rows ?? 3}
                        placeholder={field.placeholder}
                        defaultValue={field.defaultValue == null ? "" : String(field.defaultValue)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                      />
                    ) : (
                      <input
                        id={inputId}
                        name={field.name}
                        type={field.type ?? "text"}
                        required={field.required}
                        min={field.min}
                        max={field.max}
                        step={field.step ?? (field.type === "number" ? "any" : undefined)}
                        placeholder={field.placeholder}
                        defaultValue={
                          field.defaultValue == null
                            ? ""
                            : typeof field.defaultValue === "boolean"
                              ? ""
                              : String(field.defaultValue)
                        }
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                      />
                    )}
                    {field.help && <p className="mt-1 text-[11px] text-slate-500">{field.help}</p>}
                  </div>
                );
              })}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                {deleteAction && (
                  <button
                    type="button"
                    onClick={handleDelete}
                    disabled={pending}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {deleteLabel}
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={close}
                  className="rounded-lg border border-slate-200 px-3.5 py-2 text-sm"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={pending}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {pending ? "Đang lưu..." : submitLabel}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
