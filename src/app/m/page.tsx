import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, FolderKanban, HardHat, PlusCircle, Wallet } from "lucide-react";
import { StatusBadge } from "@/components/status-badge";
import { getSession } from "@/lib/auth";
import { formatVnd } from "@/lib/format";
import { PROJECT_ROLE_LABELS } from "@/lib/project-roles";
import { getMobileHomeData } from "@/lib/queries/erp-queries";
import { ROLE_LABELS } from "@/lib/roles";

export const dynamic = "force-dynamic";

const QUICK_ACTIONS = [
  { href: "/m/ghi-nhat", label: "Ghi nhật ký", sub: "DSR + chấm công", icon: HardHat },
  { href: "/m/chi-phi", label: "Khai báo chi", sub: "Chụp hóa đơn", icon: PlusCircle },
  { href: "/m/vi", label: "Ví tạm ứng", sub: "Số dư & đề xuất", icon: Wallet },
  { href: "/m/du-an", label: "Dự án", sub: "Gợi ý theo GPS", icon: FolderKanban },
];

export default async function MobileHomePage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/m");
  const data = await getMobileHomeData(session.user.id);
  const balance = data.myWallet?.balance ?? 0;

  return (
    <div className="space-y-4">
      <section className="rounded-2xl bg-gradient-to-br from-emerald-600 to-emerald-700 p-4 text-white shadow-sm">
        <p className="text-[11px] font-medium uppercase tracking-wide text-emerald-100">Xin chào</p>
        <h1 className="mt-0.5 text-lg font-bold">{session.user.name}</h1>
        <p className="text-[11px] text-emerald-100">
          {ROLE_LABELS[session.user.role] ?? session.user.role}
        </p>
        <div className="mt-3 flex items-end justify-between rounded-xl bg-white/15 px-3 py-2.5">
          <div>
            <p className="text-[11px] text-emerald-50">Số dư ví tạm ứng</p>
            <p className={`text-xl font-bold ${balance < 0 ? "text-rose-200" : "text-white"}`}>
              {formatVnd(balance)}
            </p>
          </div>
          <Link
            href="/m/vi"
            className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700"
          >
            Chi tiết <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
        {(data.myPendingAdvanceAmount > 0 || data.myPendingClaimAmount > 0) && (
          <p className="mt-2 text-[11px] text-emerald-50">
            Đang chờ duyệt: tạm ứng {formatVnd(data.myPendingAdvanceAmount)} · phiếu chi{" "}
            {formatVnd(data.myPendingClaimAmount)}
          </p>
        )}
      </section>

      <section className="grid grid-cols-2 gap-2.5">
        {QUICK_ACTIONS.map((action) => {
          const Icon = action.icon;
          return (
            <Link
              key={action.href}
              href={action.href}
              className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-xs active:bg-emerald-50"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                <Icon className="h-4 w-4" />
              </span>
              <span>
                <span className="block text-xs font-semibold text-slate-900">{action.label}</span>
                <span className="block text-[10px] text-slate-500">{action.sub}</span>
              </span>
            </Link>
          );
        })}
      </section>

      {(session.user.role === "DIRECTOR" || session.user.role === "ACCOUNTING") &&
        data.pendingClaimCountAll + data.pendingAdvanceCountAll > 0 && (
          <section className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <p className="font-semibold">Cần duyệt trên bản PC</p>
            <p className="mt-0.5">
              {data.pendingAdvanceCountAll} đề xuất tạm ứng · {data.pendingClaimCountAll} phiếu chi đang chờ.
            </p>
            <Link href="/wallet" className="mt-1.5 inline-flex items-center gap-1 font-semibold text-amber-800 underline">
              Mở trang Ví &amp; duyệt <ArrowRight className="h-3 w-3" />
            </Link>
          </section>
        )}

      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">Dự án được phân công</h2>
          <Link href="/m/du-an" className="text-[11px] font-semibold text-emerald-700">
            Tất cả dự án →
          </Link>
        </div>
        {data.memberProjects.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 bg-white p-4 text-xs text-slate-500">
            Bạn chưa được phân công vào dự án nào. Mở danh sách dự án để tìm theo tên hoặc GPS.
          </p>
        ) : (
          <ul className="space-y-2">
            {data.memberProjects.map((p) => (
              <li key={p.id}>
                <Link
                  href={`/m/du-an/${p.id}`}
                  className="block rounded-xl border border-slate-200 bg-white p-3 shadow-xs active:bg-emerald-50"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-bold text-emerald-700">{p.code}</span>
                    <StatusBadge value={p.status} />
                  </div>
                  <p className="mt-1 text-xs font-semibold text-slate-900">{p.name}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {p.customerName}
                    {p.provinceName ? ` · ${p.provinceName}` : ""}
                  </p>
                  <p className="mt-1 inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                    {PROJECT_ROLE_LABELS[p.roleInProject] ?? p.roleInProject}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="rounded-xl border border-slate-200 bg-white p-3 text-[11px] leading-relaxed text-slate-500">
        Mẹo: mở menu trình duyệt điện thoại → <strong>Thêm vào màn hình chính</strong> để dùng ERPIRR
        Mobile như ứng dụng (PWA), có biểu tượng riêng và mở toàn màn hình.
      </p>
    </div>
  );
}
