"use client";

import { useActionState } from "react";
import { Droplets, LogIn } from "lucide-react";
import { loginAction, type LoginState } from "@/app/auth-actions";

const initialState: LoginState = { error: null };

export function LoginForm({ nextPath }: { nextPath?: string }) {
  const [state, formAction, isPending] = useActionState(
    loginAction,
    initialState
  );

  return (
    <form
      action={formAction}
      className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm"
    >
      {nextPath && <input type="hidden" name="next" value={nextPath} />}
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-600 text-white">
          <Droplets className="h-6 w-6" />
        </div>
        <div>
          <h1 className="text-lg font-bold text-slate-900">Đăng nhập ERPIRR</h1>
          <p className="text-xs text-slate-500">
            Hệ thống quản trị thi công tưới tự động
          </p>
        </div>
      </div>

      {state.error && (
        <p className="mb-4 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
          {state.error}
        </p>
      )}

      <div className="space-y-4">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Email *
          </label>
          <input
            name="email"
            type="email"
            required
            autoComplete="email"
            placeholder="director@erpirr.vn"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Mật khẩu *
          </label>
          <input
            name="password"
            type="password"
            required
            autoComplete="current-password"
            placeholder="••••••••"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
          />
        </div>
      </div>

      <button
        type="submit"
        disabled={isPending}
        className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
      >
        <LogIn className="h-4 w-4" />
        <span>{isPending ? "Đang đăng nhập..." : "Đăng nhập"}</span>
      </button>

      <div className="mt-6 rounded-lg bg-slate-50 p-3 text-[11px] leading-relaxed text-slate-500">
        <p className="font-semibold text-slate-600">Tài khoản demo (mật khẩu: erpirr123)</p>
        <p>director@erpirr.vn • sales@erpirr.vn • design@erpirr.vn</p>
        <p>pm@erpirr.vn • warehouse@erpirr.vn • accounting@erpirr.vn • om@erpirr.vn</p>
      </div>
    </form>
  );
}
