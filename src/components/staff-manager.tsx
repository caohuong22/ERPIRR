"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  KeyRound,
  Lock,
  LockOpen,
  Pencil,
  Search,
  Trash2,
  UserPlus,
  UsersRound,
  X,
} from "lucide-react";
import {
  createUserAction,
  deleteUserAction,
  toggleUserActiveAction,
  updateUserAction,
  type UserActionResult,
} from "@/app/user-actions";
import { ROLE_LABELS, ROLES } from "@/lib/roles";

export interface StaffRow {
  id: string;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
  createdAt: string;
  projectCount: number;
}

const ROLE_BADGE_STYLES: Record<string, string> = {
  DIRECTOR: "border-emerald-200 bg-emerald-50 text-emerald-700",
  SALES: "border-sky-200 bg-sky-50 text-sky-700",
  DESIGN: "border-violet-200 bg-violet-50 text-violet-700",
  PM_SITE: "border-amber-200 bg-amber-50 text-amber-700",
  WAREHOUSE: "border-orange-200 bg-orange-50 text-orange-700",
  ACCOUNTING: "border-teal-200 bg-teal-50 text-teal-700",
  OM_TECH: "border-slate-200 bg-slate-100 text-slate-700",
};

function formatDateVN(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(d);
}

export function StaffManager({
  rows,
  currentUserId,
}: {
  rows: StaffRow[];
  currentUserId: string;
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<{ mode: "create" } | { mode: "edit"; user: StaffRow } | null>(
    null
  );
  const [modalError, setModalError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [rowBusyId, setRowBusyId] = useState<string | null>(null);

  const activeCount = rows.filter((r) => r.isActive).length;

  const q = search.trim().toLowerCase();
  const filtered = rows.filter((r) => {
    if (roleFilter && r.role !== roleFilter) return false;
    if (!q) return true;
    return `${r.name} ${r.email} ${ROLE_LABELS[r.role] ?? r.role}`.toLowerCase().includes(q);
  });

  function openCreate() {
    setModalError(null);
    setNotice(null);
    setError(null);
    setModal({ mode: "create" });
  }

  function openEdit(user: StaffRow) {
    setModalError(null);
    setNotice(null);
    setError(null);
    setModal({ mode: "edit", user });
  }

  function closeModal() {
    if (pending) return;
    setModal(null);
    setModalError(null);
  }

  function handleSubmit(formData: FormData) {
    setModalError(null);
    startTransition(async () => {
      const res =
        modal?.mode === "edit" ? await updateUserAction(formData) : await createUserAction(formData);
      if (!res.ok) {
        setModalError(res.error ?? "Không lưu được nhân viên");
        return;
      }
      setNotice(res.message ?? "Đã lưu nhân viên.");
      setModal(null);
      router.refresh();
    });
  }

  function runRowAction(
    userId: string,
    action: () => Promise<UserActionResult>,
    fallbackError: string
  ) {
    setNotice(null);
    setError(null);
    setRowBusyId(userId);
    startTransition(async () => {
      const res = await action();
      setRowBusyId(null);
      if (!res.ok) {
        setError(res.error ?? fallbackError);
        return;
      }
      setNotice(res.message ?? "Đã cập nhật.");
      router.refresh();
    });
  }

  function handleToggleActive(user: StaffRow) {
    const fd = new FormData();
    fd.set("id", user.id);
    fd.set("nextActive", String(!user.isActive));
    runRowAction(
      user.id,
      () => toggleUserActiveAction(fd),
      "Không cập nhật được trạng thái tài khoản"
    );
  }

  function handleDelete(user: StaffRow) {
    const ok = window.confirm(
      `Xoá nhân viên ${user.name} (${user.email})?\n\nNếu nhân viên đã có dữ liệu ví tạm ứng, hệ thống sẽ chuyển tài khoản sang Tạm ngưng thay vì xoá cứng.`
    );
    if (!ok) return;
    const fd = new FormData();
    fd.set("id", user.id);
    runRowAction(user.id, () => deleteUserAction(fd), "Không xoá được nhân viên");
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600">
            <UsersRound className="h-3.5 w-3.5" />
            {rows.length} nhân viên · {activeCount} đang hoạt động
          </span>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 self-start rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 sm:self-auto"
        >
          <UserPlus className="h-4 w-4" />
          <span>Thêm nhân viên</span>
        </button>
      </div>

      {notice && (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
          {notice}
        </p>
      )}
      {error && (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">{error}</p>
      )}

      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm theo tên, email, vai trò..."
            aria-label="Tìm nhân viên"
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-8 pr-3 text-sm focus:border-emerald-500 focus:outline-none"
          />
        </div>
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          aria-label="Lọc theo vai trò"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
        >
          <option value="">Tất cả vai trò</option>
          {ROLES.map((role) => (
            <option key={role} value={role}>
              {ROLE_LABELS[role] ?? role}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-2.5">Nhân viên</th>
              <th className="px-4 py-2.5">Vai trò</th>
              <th className="px-4 py-2.5">Trạng thái</th>
              <th className="px-4 py-2.5 text-center">Dự án</th>
              <th className="px-4 py-2.5">Ngày tạo</th>
              <th className="px-4 py-2.5 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-500">
                  Không có nhân viên phù hợp.
                </td>
              </tr>
            )}
            {filtered.map((u) => {
              const isSelf = u.id === currentUserId;
              const busy = pending && rowBusyId === u.id;
              return (
                <tr key={u.id} className={u.isActive ? undefined : "bg-slate-50/70"}>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-900">
                      {u.name}
                      {isSelf && (
                        <span className="ml-1.5 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">
                          Bạn
                        </span>
                      )}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">{u.email}</p>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <span
                      className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                        ROLE_BADGE_STYLES[u.role] ??
                        "border-slate-200 bg-slate-100 text-slate-700"
                      }`}
                    >
                      {ROLE_LABELS[u.role] ?? u.role}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <span
                      className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                        u.isActive
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                          : "border-slate-200 bg-slate-100 text-slate-500"
                      }`}
                    >
                      {u.isActive ? "Đang hoạt động" : "Tạm ngưng"}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-center text-xs text-slate-600">
                    {u.projectCount}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                    {formatDateVN(u.createdAt)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEdit(u)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                      >
                        <Pencil className="h-3 w-3" />
                        Sửa
                      </button>
                      {!isSelf && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleToggleActive(u)}
                            disabled={busy}
                            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium disabled:opacity-50 ${
                              u.isActive
                                ? "border-amber-200 text-amber-700 hover:bg-amber-50"
                                : "border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                            }`}
                          >
                            {u.isActive ? (
                              <>
                                <Lock className="h-3 w-3" />
                                Khoá
                              </>
                            ) : (
                              <>
                                <LockOpen className="h-3 w-3" />
                                Kích hoạt
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(u)}
                            disabled={busy}
                            className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                          >
                            <Trash2 className="h-3 w-3" />
                            Xoá
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {modal && (
        <div
          className="fixed inset-0 z-[80] flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={modal.mode === "edit" ? "Sửa nhân viên" : "Thêm nhân viên"}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeModal();
          }}
        >
          <form
            key={modal.mode === "edit" ? modal.user.id : "create"}
            action={handleSubmit}
            className="my-8 w-full max-w-lg rounded-xl bg-white p-5 shadow-xl"
          >
            {modal.mode === "edit" && <input type="hidden" name="id" value={modal.user.id} />}
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {modal.mode === "edit" ? "Sửa thông tin nhân viên" : "Thêm nhân viên mới"}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {modal.mode === "edit"
                    ? "Cập nhật họ tên, email đăng nhập, vai trò hoặc đặt lại mật khẩu."
                    : "Tạo tài khoản đăng nhập mới cho nhân viên. Mật khẩu do Giám đốc đặt."}
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Đóng"
                className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {modalError && (
              <p className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {modalError}
              </p>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Họ và tên *
                </label>
                <input
                  name="name"
                  required
                  minLength={2}
                  defaultValue={modal.mode === "edit" ? modal.user.name : ""}
                  placeholder="VD: Nguyễn Văn A"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Email đăng nhập *
                </label>
                <input
                  name="email"
                  type="email"
                  required
                  defaultValue={modal.mode === "edit" ? modal.user.email : ""}
                  placeholder="nhanvien@congty.vn"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Vai trò *
                </label>
                {modal.mode === "edit" && modal.user.id === currentUserId ? (
                  <>
                    <input type="hidden" name="role" value={modal.user.role} />
                    <select
                      disabled
                      value={modal.user.role}
                      aria-label="Vai trò"
                      className="w-full rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-sm text-slate-500"
                    >
                      <option value={modal.user.role}>
                        {ROLE_LABELS[modal.user.role] ?? modal.user.role}
                      </option>
                    </select>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Không thể tự đổi vai trò của chính mình.
                    </p>
                  </>
                ) : (
                  <select
                    name="role"
                    required
                    defaultValue={modal.mode === "edit" ? modal.user.role : "PM_SITE"}
                    aria-label="Vai trò"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                  >
                    {ROLES.map((role) => (
                      <option key={role} value={role}>
                        {ROLE_LABELS[role] ?? role}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  {modal.mode === "edit" ? "Đặt lại mật khẩu (để trống nếu không đổi)" : "Mật khẩu *"}
                </label>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    name={modal.mode === "edit" ? "newPassword" : "password"}
                    type="password"
                    required={modal.mode === "create"}
                    minLength={8}
                    autoComplete="new-password"
                    placeholder={
                      modal.mode === "edit"
                        ? "Tối thiểu 8 ký tự nếu đổi"
                        : "Tối thiểu 8 ký tự"
                    }
                    className="w-full rounded-lg border border-slate-300 py-2 pl-8 pr-3 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  {modal.mode === "edit"
                    ? "Đổi mật khẩu sẽ đăng xuất mọi phiên đang đăng nhập của nhân viên này."
                    : "Nhân viên dùng email + mật khẩu này để đăng nhập. Nên đổi mật khẩu ngay sau lần đầu."}
                </p>
              </div>
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={closeModal}
                className="rounded-lg border border-slate-200 px-3.5 py-2 text-sm"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={pending}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {pending
                  ? "Đang lưu..."
                  : modal.mode === "edit"
                    ? "Lưu thay đổi"
                    : "Tạo nhân viên"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
