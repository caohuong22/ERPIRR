"use client";

import { useState, useTransition } from "react";
import { BookOpen, FolderPlus, Plus } from "lucide-react";
import {
  createCashCategoryAction,
  createExpenseContentTemplateAction,
  toggleCashCategoryAction,
  toggleExpenseContentTemplateAction,
} from "@/app/wallet-actions";
import { InlineActionButton } from "@/components/wallet-inline-actions";

interface Category {
  id: string;
  code: string;
  name: string;
  parentId: string | null;
  roleScope: string;
  keywords: string | null;
  defaultLimit: number;
  sortOrder: number;
  isActive: boolean;
}

interface Template {
  id: string;
  name: string;
  normalizedName: string;
  categoryId: string | null;
  keywords: string | null;
  defaultAmount: number;
  isActive: boolean;
}

export function WalletLibrary({
  categories,
  templates,
  canManageCategories,
  canManageTemplates,
}: {
  categories: Category[];
  templates: Template[];
  canManageCategories: boolean;
  canManageTemplates: boolean;
}) {
  const [activeForm, setActiveForm] = useState<"NONE" | "CATEGORY" | "TEMPLATE">("NONE");
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();
  const [categoryFormKey, setCategoryFormKey] = useState(0);
  const [templateFormKey, setTemplateFormKey] = useState(0);

  const parents = categories.filter((c) => !c.parentId);
  const leafCategories = categories.filter((c) => c.parentId);
  const categoryName = new Map(categories.map((c) => [c.id, c.name]));
  const templateFormCategories = leafCategories.filter((c) => c.roleScope !== "ACCOUNTING" && c.isActive);

  function runForm(
    action: (fd: FormData) => Promise<{ ok: boolean; error?: string }>,
    successMsg: string,
    reset: () => void
  ) {
    return (formData: FormData) => {
      setFeedback(null);
      startTransition(async () => {
        const res = await action(formData);
        if (!res.ok) {
          setFeedback({ ok: false, text: res.error ?? "Có lỗi xảy ra" });
        } else {
          setFeedback({ ok: true, text: successMsg });
          reset();
          setActiveForm("NONE");
        }
      });
    };
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <BookOpen className="h-4 w-4 text-emerald-600" />
            Thư viện mục chi & Thư viện nội dung chi
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Mục chi dùng cho Quick Chips; nội dung chi dùng để gợi ý tự động khi kỹ sư gõ phím (không phân biệt dấu).
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canManageCategories && (
            <button
              type="button"
              onClick={() => { setFeedback(null); setActiveForm((v) => (v === "CATEGORY" ? "NONE" : "CATEGORY")); }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <FolderPlus className="h-3.5 w-3.5" /> + Thêm mục chi
            </button>
          )}
          <button
            type="button"
            onClick={() => { setFeedback(null); setActiveForm((v) => (v === "TEMPLATE" ? "NONE" : "TEMPLATE")); }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" /> + Thêm nội dung chi
          </button>
        </div>
      </div>

      {feedback && (
        <div className={`mb-3 rounded-lg px-4 py-2.5 text-xs font-medium ${feedback.ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-700"}`}>
          {feedback.text}
        </div>
      )}

      {activeForm === "CATEGORY" && canManageCategories && (
        <form
          key={categoryFormKey}
          action={runForm(createCashCategoryAction, "Đã thêm mục chi vào thư viện!", () => setCategoryFormKey((k) => k + 1))}
          className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-4"
        >
          <h3 className="mb-3 text-sm font-semibold text-slate-900">Thêm mục chi vào Thư viện mục chi</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">Tên mục chi *</label>
              <input name="name" required placeholder="VD: Mua vật tư điện, Thuê máy khoan..." className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Thuộc nhóm lớn</label>
              <select name="parentId" defaultValue="" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                <option value="">— Tạo nhóm lớn mới —</option>
                {parents.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Phạm vi (nếu tạo nhóm mới)</label>
              <select name="roleScope" defaultValue="FIELD" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                <option value="FIELD">Hiện trường (Quick Chips kỹ sư)</option>
                <option value="ACCOUNTING">Kế toán</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">Từ khóa gợi ý (phân cách bằng dấu phẩy)</label>
              <input name="keywords" placeholder="VD: vật tư điện, dây điện, cb, ổ cắm" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Mức chuẩn gợi ý (VNĐ)</label>
              <input name="defaultLimit" type="number" min="0" step="10000" defaultValue="0" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
            </div>
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" onClick={() => setActiveForm("NONE")} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600">Hủy</button>
            <button type="submit" disabled={isPending} className="rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-60">
              {isPending ? "Đang lưu..." : "Lưu mục chi"}
            </button>
          </div>
        </form>
      )}

      {activeForm === "TEMPLATE" && (
        <form
          key={templateFormKey}
          action={runForm(createExpenseContentTemplateAction, "Đã thêm nội dung chi vào thư viện gợi ý!", () => setTemplateFormKey((k) => k + 1))}
          className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-4"
        >
          <h3 className="mb-3 text-sm font-semibold text-slate-900">Thêm nội dung chi vào Thư viện nội dung chi</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">Nội dung chi mẫu *</label>
              <input name="name" required placeholder="VD: Mua dây điện & ổ cắm hiện trường" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Mục chi gợi ý</label>
              <select name="categoryId" defaultValue="" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                <option value="">— Không gắn mục chi —</option>
                {templateFormCategories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Số tiền mặc định (VNĐ)</label>
              <input name="defaultAmount" type="number" min="0" step="1000" defaultValue="0" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
            </div>
            <div className="sm:col-span-4">
              <label className="mb-1 block text-xs font-medium text-slate-700">Từ khóa gõ tắt (phân cách bằng dấu phẩy)</label>
              <input name="keywords" placeholder="VD: dây điện, ổ cắm, cb, vật tư điện" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
            </div>
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" onClick={() => setActiveForm("NONE")} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600">Hủy</button>
            <button type="submit" disabled={isPending} className="rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-60">
              {isPending ? "Đang lưu..." : "Lưu nội dung chi"}
            </button>
          </div>
        </form>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Thư viện mục chi ({leafCategories.length} mục chi tiết)
          </h3>
          <div className="max-h-80 space-y-2 overflow-y-auto pr-1 text-xs">
            {parents.map((parent) => (
              <div key={parent.id} className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className={`font-semibold ${parent.isActive ? "text-slate-900" : "text-slate-400 line-through"}`}>
                    {parent.name}{" "}
                    <span className="font-normal text-slate-500">
                      ({parent.roleScope === "ACCOUNTING" ? "Kế toán" : "Hiện trường"})
                    </span>
                  </span>
                  {canManageCategories && (
                    <InlineActionButton
                      action={toggleCashCategoryAction}
                      fields={{ categoryId: parent.id, nextActive: String(!parent.isActive) }}
                      label={parent.isActive ? "Ẩn" : "Bật"}
                      className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-600 hover:bg-slate-100"
                    />
                  )}
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {categories.filter((c) => c.parentId === parent.id).map((child) => (
                    <span
                      key={child.id}
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] ${
                        child.isActive ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-white text-slate-400 line-through"
                      }`}
                      title={child.keywords ?? ""}
                    >
                      {child.name}
                      {child.defaultLimit > 0 && ` • ${Math.round(child.defaultLimit).toLocaleString("vi-VN")}đ`}
                      {canManageCategories && (
                        <InlineActionButton
                          action={toggleCashCategoryAction}
                          fields={{ categoryId: child.id, nextActive: String(!child.isActive) }}
                          label="↻"
                          className="ml-0.5 text-[11px] text-slate-500 hover:text-slate-800"
                        />
                      )}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Thư viện nội dung chi ({templates.length} mẫu gợi ý)
          </h3>
          <div className="max-h-80 space-y-1.5 overflow-y-auto pr-1 text-xs">
            {templates.length === 0 && <p className="text-slate-500">Chưa có nội dung chi nào.</p>}
            {templates.map((t) => (
              <div
                key={t.id}
                className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 ${
                  t.isActive ? "border-slate-200 bg-white" : "border-slate-100 bg-slate-50 text-slate-400"
                }`}
              >
                <div className="min-w-0">
                  <div className={`truncate font-medium ${t.isActive ? "text-slate-800" : "line-through"}`}>{t.name}</div>
                  <div className="truncate text-[11px] text-slate-500">
                    {t.categoryId ? categoryName.get(t.categoryId) ?? "—" : "Chưa gắn mục chi"}
                    {t.defaultAmount > 0 ? ` • ${Math.round(t.defaultAmount).toLocaleString("vi-VN")} đ` : ""}
                    {t.keywords ? ` • từ khóa: ${t.keywords}` : ""}
                  </div>
                </div>
                {canManageTemplates && (
                  <InlineActionButton
                    action={toggleExpenseContentTemplateAction}
                    fields={{ templateId: t.id, nextActive: String(!t.isActive) }}
                    label={t.isActive ? "Ẩn" : "Bật"}
                    className="shrink-0 rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-600 hover:bg-slate-100"
                  />
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
