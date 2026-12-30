"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import {
  ArrowLeftRight,
  HandCoins,
  ReceiptText,
  RotateCcw,
  Settings2,
} from "lucide-react";
import {
  createExpenseClaimAction,
  createExpenseContentTemplateAction,
  createTransferAction,
  recordRefundAction,
  requestAdvanceAction,
  setWalletLimitAction,
} from "@/app/wallet-actions";
import { normalizeText } from "@/lib/text";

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

interface ContentTemplate {
  id: string;
  name: string;
  normalizedName: string;
  categoryId: string | null;
  keywords: string | null;
  defaultAmount: number;
  isActive: boolean;
}

interface WalletFormsProps {
  projects: Array<{ id: string; code: string; name: string }>;
  categories: Category[];
  contentTemplates: ContentTemplate[];
  targetUsers: Array<{ id: string; name: string; role: string; email: string }>;
  wallets: Array<{ id: string; balance: number; user: { id: string; name: string } }>;
  role: string;
  currentUserId: string;
}

export function WalletForms({
  projects,
  categories,
  contentTemplates,
  targetUsers,
  wallets,
  role,
  currentUserId,
}: WalletFormsProps) {
  const [activeForm, setActiveForm] = useState<
    "NONE" | "ADVANCE" | "CLAIM" | "TRANSFER" | "REFUND" | "LIMIT"
  >("NONE");
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  const canRequest = ["PM_SITE", "DESIGN", "SALES", "DIRECTOR"].includes(role);
  const canManage = role === "DIRECTOR" || role === "ACCOUNTING";

  const [templates, setTemplates] = useState<ContentTemplate[]>(contentTemplates);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [templateHint, setTemplateHint] = useState<string | null>(null);

  // Đồng bộ lại thư viện khi trang refresh sau khi thêm/ẩn mẫu từ Thư viện nội dung chi
  useEffect(() => {
    setTemplates(contentTemplates);
  }, [contentTemplates]);

  const leafCategories = useMemo(
    () => categories.filter((c) => c.parentId && c.roleScope !== "ACCOUNTING" && c.isActive),
    [categories]
  );
  const parentName = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) map.set(c.id, c.name);
    return map;
  }, [categories]);

  const [claimCategoryId, setClaimCategoryId] = useState(leafCategories[0]?.id ?? "");
  const [claimAmount, setClaimAmount] = useState("500000");
  const [claimDescription, setClaimDescription] = useState("");
  const [claimDate, setClaimDate] = useState("");

  // Mặc định ngày chi = ngày hiện tại theo múi giờ trình duyệt (khi anh không chọn)
  useEffect(() => {
    const now = new Date();
    const localToday = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 10);
    setClaimDate(localToday);
  }, []);

  const selectedCategory = leafCategories.find((c) => c.id === claimCategoryId);

  const claimOverLimit =
    selectedCategory &&
    selectedCategory.defaultLimit > 0 &&
    Number(claimAmount || 0) > selectedCategory.defaultLimit;

  const categoryNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) map.set(c.id, c.name);
    return map;
  }, [categories]);

  const normalizedClaimDescription = normalizeText(claimDescription);
  const descriptionSuggestions = useMemo(() => {
    const q = normalizedClaimDescription;
    if (q.length < 1) return [];
    const scored = templates
      .filter((t) => t.isActive && t.normalizedName !== q)
      .map((t) => {
        const keywordNorm = (t.keywords ?? "").split(",").map((k) => normalizeText(k)).filter(Boolean);
        const nameMatch = t.normalizedName.includes(q);
        const keywordMatch = keywordNorm.some((k) => k.includes(q) || q.includes(k));
        if (!nameMatch && !keywordMatch) return null;
        const score = t.normalizedName.startsWith(q) ? 0 : nameMatch ? 1 : 2;
        return { t, score };
      })
      .filter((x): x is { t: ContentTemplate; score: number } => x !== null)
      .sort((a, b) => a.score - b.score || a.t.name.localeCompare(b.t.name, "vi"));
    return scored.slice(0, 8).map((x) => x.t);
  }, [normalizedClaimDescription, templates]);

  const exactTemplateExists = templates.some(
    (t) => t.isActive && t.normalizedName === normalizedClaimDescription
  );

  function applyTemplate(t: ContentTemplate) {
    setClaimDescription(t.name);
    if (t.categoryId && leafCategories.some((c) => c.id === t.categoryId)) {
      setClaimCategoryId(t.categoryId);
    }
    if (t.defaultAmount > 0) setClaimAmount(String(t.defaultAmount));
  }

  function saveDescriptionToLibrary() {
    const name = claimDescription.trim();
    if (name.length < 2) return;
    setTemplateHint(null);
    setSavingTemplate(true);
    const fd = new FormData();
    fd.set("name", name);
    if (claimCategoryId) fd.set("categoryId", claimCategoryId);
    fd.set("defaultAmount", String(Number(claimAmount) > 0 ? Number(claimAmount) : 0));
    startTransition(async () => {
      const res = await createExpenseContentTemplateAction(fd);
      setSavingTemplate(false);
      if (!res.ok) {
        setTemplateHint(res.error ?? "Không lưu được vào thư viện");
        return;
      }
      const saved = res.template;
      if (saved) {
        setTemplates((prev) => {
          const others = prev.filter((t) => t.id !== saved.id && t.normalizedName !== saved.normalizedName);
          return [...others, saved].sort((a, b) => a.name.localeCompare(b.name, "vi"));
        });
      }
      setTemplateHint("Đã lưu vào thư viện nội dung chi — lần sau chỉ cần gõ để gợi ý!");
    });
  }

  const keywordSuggestions = useMemo(() => {
    const desc = normalizeText(claimDescription);
    if (!desc) return [];
    return leafCategories
      .filter((c) => {
        if (c.id === claimCategoryId) return false;
        const keywords = (c.keywords ?? "")
          .split(",")
          .map((k) => normalizeText(k))
          .filter(Boolean);
        return keywords.some((k) => desc.includes(k));
      })
      .slice(0, 3);
  }, [claimDescription, leafCategories, claimCategoryId]);

  const toggle = (target: typeof activeForm) => {
    setFeedback(null);
    setActiveForm((prev) => (prev === target ? "NONE" : target));
  };

  function runAction(
    action: (fd: FormData) => Promise<{ ok: boolean; error?: string }>,
    successMsg: string
  ) {
    return (formData: FormData) => {
      setFeedback(null);
      startTransition(async () => {
        const res = await action(formData);
        if (!res.ok) {
          setFeedback({ ok: false, text: res.error ?? "Có lỗi xảy ra" });
        } else {
          setFeedback({ ok: true, text: successMsg });
          setActiveForm("NONE");
        }
      });
    };
  }

  const btn = "inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {canRequest && (
          <>
            <button type="button" onClick={() => toggle("ADVANCE")} className={`${btn} bg-emerald-600 text-white hover:bg-emerald-700`}>
              <HandCoins className="h-4 w-4" /> + Đề xuất tạm ứng
            </button>
            <button type="button" onClick={() => toggle("CLAIM")} className={`${btn} bg-slate-900 text-white hover:bg-slate-800`}>
              <ReceiptText className="h-4 w-4" /> + Khai báo chi
            </button>
            <button type="button" onClick={() => toggle("TRANSFER")} className={`${btn} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}>
              <ArrowLeftRight className="h-4 w-4" /> + Chuyển quỹ kỹ sư
            </button>
          </>
        )}
        {canManage && (
          <>
            <button type="button" onClick={() => toggle("REFUND")} className={`${btn} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}>
              <RotateCcw className="h-4 w-4" /> Ghi nhận hoàn ứng
            </button>
            <button type="button" onClick={() => toggle("LIMIT")} className={`${btn} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}>
              <Settings2 className="h-4 w-4" /> Thiết lập hạn mức ví
            </button>
          </>
        )}
      </div>

      {feedback && (
        <div className={`rounded-lg px-4 py-2.5 text-xs font-medium ${feedback.ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-700"}`}>
          {feedback.text}
        </div>
      )}

      {activeForm === "ADVANCE" && (
        <form
          action={runAction(requestAdvanceAction, "Đã gửi đề xuất tạm ứng — chờ Giám đốc duyệt!")}
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
        >
          <h3 className="mb-3 text-sm font-semibold text-slate-900">Đề xuất tạm ứng (chưa tính chi phí công trình)</h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">Công trình *</label>
              <select name="projectId" required className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.code} — {p.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Số tiền đề xuất (VNĐ) *</label>
              <input name="amount" type="number" min="10000" step="10000" defaultValue="2000000" required className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Mục đích *</label>
              <input name="purpose" required placeholder="VD: Tạm ứng vật tư phụ, đi lại khảo sát" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={() => setActiveForm("NONE")} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600">Hủy</button>
            <button type="submit" disabled={isPending} className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60">
              {isPending ? "Đang gửi..." : "Gửi đề xuất tạm ứng"}
            </button>
          </div>
        </form>
      )}

      {activeForm === "CLAIM" && (
        <form
          action={runAction(createExpenseClaimAction, "Đã gửi khai báo chi — chờ duyệt trừ ví & cộng chi phí công trình!")}
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
        >
          <h3 className="mb-3 text-sm font-semibold text-slate-900">Khai báo chi (Quick Chips + gợi ý theo từ khóa + cảnh báo định mức)</h3>
          <input type="hidden" name="categoryId" value={claimCategoryId} />
          <div className="mb-3">
            <p className="mb-1.5 text-xs font-medium text-slate-700">Chọn nhanh hạng mục chi *</p>
            <div className="flex flex-wrap gap-1.5">
              {leafCategories.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setClaimCategoryId(c.id)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                    claimCategoryId === c.id
                      ? "border-emerald-600 bg-emerald-600 text-white"
                      : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {c.name}
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Công trình *</label>
              <select name="projectId" required className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.code} — {p.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Hạng mục chi tiết *</label>
              <select value={claimCategoryId} onChange={(e) => setClaimCategoryId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                {leafCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {parentName.get(c.parentId ?? "") ?? "Khác"} › {c.name}
                  </option>
                ))}
              </select>
              {selectedCategory && selectedCategory.defaultLimit > 0 && (
                <p className={`mt-1 text-[11px] ${claimOverLimit ? "font-semibold text-amber-700" : "text-slate-500"}`}>
                  Mức chuẩn gợi ý: {selectedCategory.defaultLimit.toLocaleString("vi-VN")} đ
                  {claimOverLimit ? " — ⚠ Bạn nhập vượt định mức gợi ý, kế toán sẽ kiểm tra kỹ!" : ""}
                </p>
              )}
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Số tiền (VNĐ) *</label>
              <input name="amount" type="number" min="1000" step="1000" value={claimAmount} onChange={(e) => setClaimAmount(e.target.value)} required className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Ngày chi</label>
              <input
                name="expenseDate"
                type="date"
                value={claimDate}
                onChange={(e) => setClaimDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <p className="mt-1 text-[11px] text-slate-500">Mặc định là ngày hiện tại nếu không chọn.</p>
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Nội dung chi * (gõ để gợi ý từ thư viện nội dung chi)
              </label>
              <input
                name="description"
                required
                autoComplete="off"
                value={claimDescription}
                onChange={(e) => {
                  setClaimDescription(e.target.value);
                  setTemplateHint(null);
                }}
                placeholder="VD: Đổ dầu xe máy đi công trình; mua keo, ốc vít, băng tan"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />

              {descriptionSuggestions.length > 0 && (
                <div className="mt-1 max-h-48 overflow-y-auto rounded-lg border border-emerald-200 bg-white shadow-sm">
                  {descriptionSuggestions.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => applyTemplate(t)}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-emerald-50"
                    >
                      <span className="font-medium text-slate-800">{t.name}</span>
                      <span className="shrink-0 text-[11px] text-slate-500">
                        {t.categoryId ? categoryNameById.get(t.categoryId) ?? "" : "Chưa gắn mục"}
                        {t.defaultAmount > 0 ? ` • ${Math.round(t.defaultAmount).toLocaleString("vi-VN")} đ` : ""}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {claimDescription.trim().length >= 2 && !exactTemplateExists && (
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={saveDescriptionToLibrary}
                    disabled={savingTemplate || isPending}
                    className="rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-60"
                  >
                    {savingTemplate ? "Đang lưu..." : "+ Lưu nội dung này vào thư viện nội dung chi"}
                  </button>
                  {templateHint && (
                    <span className="text-[11px] text-slate-500">{templateHint}</span>
                  )}
                </div>
              )}
              {exactTemplateExists && (
                <p className="mt-1 text-[11px] text-emerald-700">✓ Nội dung này đã có trong thư viện nội dung chi.</p>
              )}

              {keywordSuggestions.length > 0 && (
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                  <span>Gợi ý hạng mục:</span>
                  {keywordSuggestions.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setClaimCategoryId(c.id)}
                      className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700 hover:bg-emerald-100"
                    >
                      {c.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">Ảnh hóa đơn / chứng từ (JPG, PNG, PDF ≤ 5MB)</label>
              <input name="receipt" type="file" accept="image/*,application/pdf" className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs" />
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={() => setActiveForm("NONE")} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600">Hủy</button>
            <button type="submit" disabled={isPending} className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60">
              {isPending ? "Đang gửi..." : "Gửi khai báo chi"}
            </button>
          </div>
        </form>
      )}

      {activeForm === "TRANSFER" && (
        <form
          action={runAction(createTransferAction, "Đã tạo lệnh chuyển quỹ — chờ kỹ sư nhận xác nhận!")}
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
        >
          <h3 className="mb-3 text-sm font-semibold text-slate-900">Chuyển quỹ ngang cho kỹ sư khác (người nhận xác nhận trên app)</h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Kỹ sư nhận quỹ *</label>
              <select name="toUserId" required className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                {targetUsers.filter((u) => u.id !== currentUserId).map((u) => (
                  <option key={u.id} value={u.id}>{u.name} ({u.email})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Số tiền chuyển (VNĐ) *</label>
              <input name="amount" type="number" min="10000" step="10000" defaultValue="500000" required className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">Ghi chú</label>
              <input name="note" placeholder="VD: Bàn giao tiền mặt tại công trình" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={() => setActiveForm("NONE")} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600">Hủy</button>
            <button type="submit" disabled={isPending} className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60">
              {isPending ? "Đang tạo..." : "Tạo lệnh chuyển quỹ"}
            </button>
          </div>
        </form>
      )}

      {activeForm === "REFUND" && (
        <form
          action={runAction(recordRefundAction, "Đã ghi nhận hoàn ứng, giảm số dư ví và tăng dòng tiền thu!")}
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
        >
          <h3 className="mb-3 text-sm font-semibold text-slate-900">Ghi nhận kỹ sư hoàn ứng tiền thừa về công ty</h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Ví kỹ sư *</label>
              <select name="walletId" required className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>{w.user.name} — số dư {Math.round(w.balance).toLocaleString("vi-VN")} đ</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Công trình ghi nhận *</label>
              <select name="projectId" required className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.code} — {p.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Số tiền hoàn (VNĐ) *</label>
              <input name="amount" type="number" min="1000" step="1000" required className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Ghi chú</label>
              <input name="note" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={() => setActiveForm("NONE")} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600">Hủy</button>
            <button type="submit" disabled={isPending} className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60">
              {isPending ? "Đang ghi..." : "Xác nhận hoàn ứng"}
            </button>
          </div>
        </form>
      )}

      {activeForm === "LIMIT" && (
        <form
          action={runAction(setWalletLimitAction, "Đã cập nhật hạn mức tạm ứng cho ví!")}
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
        >
          <h3 className="mb-3 text-sm font-semibold text-slate-900">Thiết lập hạn mức tạm ứng (trần tạm ứng) cho ví kỹ sư</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Ví kỹ sư *</label>
              <select name="walletId" required className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>{w.user.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Hạn mức (VNĐ) *</label>
              <input name="advanceLimit" type="number" min="0" step="100000" placeholder="VD: 10000000" required className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={() => setActiveForm("NONE")} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600">Hủy</button>
            <button type="submit" disabled={isPending} className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60">
              {isPending ? "Đang lưu..." : "Lưu hạn mức"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
