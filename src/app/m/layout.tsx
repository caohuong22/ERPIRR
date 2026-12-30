import Link from "next/link";
import { redirect } from "next/navigation";
import { Droplets, LogOut } from "lucide-react";
import { logoutAction } from "@/app/auth-actions";
import { MobileBottomNav } from "@/components/mobile-bottom-nav";
import { OfflineSync } from "@/components/offline-sync";
import { PwaRegister } from "@/components/pwa-register";
import { getSession } from "@/lib/auth";
import { ROLE_LABELS } from "@/lib/roles";

export const metadata = {
  title: "ERPIRR Mobile — Hiện trường",
};

export default async function MobileLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const session = await getSession();
  if (!session) redirect("/login?next=/m");

  return (
    <div className="min-h-screen bg-slate-50 pb-20 text-slate-900">
      <PwaRegister />
      <OfflineSync />
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-md items-center justify-between px-4 py-2.5">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white">
              <Droplets className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-bold leading-tight text-slate-900">ERPIRR Mobile</p>
              <p className="text-[10px] text-slate-500">
                {session.user.name} · {ROLE_LABELS[session.user.role] ?? session.user.role}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <Link
              href="/"
              className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
            >
              Bản PC
            </Link>
            <form action={logoutAction}>
              <button
                type="submit"
                aria-label="Đăng xuất"
                className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-md px-4 py-4">{children}</main>
      <MobileBottomNav />
    </div>
  );
}
