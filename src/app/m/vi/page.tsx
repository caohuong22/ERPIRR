import Link from "next/link";
import { redirect } from "next/navigation";
import { StatusBadge } from "@/components/status-badge";
import { MobileAdvanceForm } from "@/components/mobile-advance-form";
import { getSession } from "@/lib/auth";
import { formatDateVi, formatVnd } from "@/lib/format";
import { getAccessibleProjectIds } from "@/lib/project-access";
import { getWalletWorkspace } from "@/lib/queries/erp-queries";

export const dynamic = "force-dynamic";

const TX_LABELS: Record<string, string> = {
  ADVANCE: "Cấp tạm ứng (+)",
  EXPENSE: "Chi đã duyệt (-)",
  REFUND: "Hoàn ứng (-)",
  TRANSFER_IN: "Nhận chuyển quỹ (+)",
  TRANSFER_OUT: "Chuyển quỹ (-)",
  ADJUSTMENT: "Điều chỉnh",
};

export default async function MobileWalletPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/m/vi");
  const role = session.user.role;
  const accessibleProjectIds = await getAccessibleProjectIds(session.user);
  const data = await getWalletWorkspace(session.user, accessibleProjectIds);
  const { myWallet, advances, claims, projects } = data;

  const myAdvances = myWallet ? advances.filter((a) => a.walletId === myWallet.id) : [];
  const myClaims = myWallet ? claims.filter((c) => c.walletId === myWallet.id) : [];
  const canRequestAdvance = role === "PM_SITE" || role === "DESIGN" || role === "SALES";
  const balance = myWallet?.balance ?? 0;
  const pendingAdvance = myAdvances.filter((a) => a.status === "PENDING").reduce((s, a) => s + a.amount, 0);
  const pendingClaim = myClaims.filter((c) => c.status === "PENDING").reduce((s, c) => s + c.amount, 0);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-bold text-slate-900">Ví tạm ứng của tôi</h1>
        <p className="text-xs text-slate-500">
          Theo dõi số dư, đề xuất tạm ứng và sao kê cá nhân ngay trên điện thoại.
        </p>
      </div>

      <section className="rounded-2xl bg-gradient-to-br from-emerald-600 to-emerald-700 p-4 text-white shadow-sm">
        <p className="text-[11px] text-emerald-100">Số dư ví hiện tại</p>
        <p className={`mt-1 text-3xl font-bold ${balance < 0 ? "text-rose-200" : "text-white"}`}>
          {formatVnd(balance)}
        </p>
        <p className="mt-1 text-[11px] text-emerald-50">
          {balance < 0
            ? "Bạn đang chi tiền túi — công ty cần hoàn lại."
            : "Tiền tạm ứng công ty đang giao cho bạn giữ."}
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
          <div className="rounded-xl bg-white/15 px-3 py-2">
            <p className="text-emerald-50">Hạn mức tạm ứng</p>
            <p className="mt-0.5 font-bold">{formatVnd(myWallet?.advanceLimit ?? 0)}</p>
          </div>
          <div className="rounded-xl bg-white/15 px-3 py-2">
            <p className="text-emerald-50">Đang chờ duyệt</p>
            <p className="mt-0.5 font-bold">{formatVnd(pendingAdvance + pendingClaim)}</p>
          </div>
        </div>
      </section>

      <Link
        href="/m/chi-phi"
        className="flex items-center justify-center rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white shadow-xs active:bg-slate-800"
      >
        + Khai báo chi phí hiện trường
      </Link>

      {canRequestAdvance ? (
        <MobileAdvanceForm
          projects={projects}
          advanceLimit={myWallet?.advanceLimit ?? 0}
        />
      ) : (
        <p className="rounded-xl border border-dashed border-slate-200 bg-white p-3 text-[11px] text-slate-500">
          Vai trò hiện tại không tạo đề xuất tạm ứng mới (chỉ Kỹ sư thiết kế / Chỉ huy trưởng / Kinh doanh). Bạn vẫn có thể khai báo chi phí.
        </p>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
        <h2 className="text-sm font-bold text-slate-900">Phiếu chi của tôi ({myClaims.length})</h2>
        {myClaims.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">Chưa có phiếu chi nào.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {myClaims.slice(0, 6).map((c) => (
              <li key={c.id} className="flex items-start justify-between gap-2 rounded-lg border border-slate-100 px-2.5 py-2 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-800">
                    {c.claimNo} · {c.category.name}
                  </p>
                  <p className="truncate text-[11px] text-slate-500">{c.description}</p>
                  <p className="text-[10px] text-slate-400">
                    {c.project.code} · {formatDateVi(c.expenseDate)}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-bold text-slate-900">{formatVnd(c.amount)}</p>
                  <StatusBadge value={c.status} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
        <h2 className="text-sm font-bold text-slate-900">Đề xuất tạm ứng của tôi ({myAdvances.length})</h2>
        {myAdvances.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">Chưa có đề xuất tạm ứng.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {myAdvances.slice(0, 6).map((a) => (
              <li key={a.id} className="flex items-start justify-between gap-2 rounded-lg border border-slate-100 px-2.5 py-2 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-800">
                    {a.requestNo} · {a.project.code}
                  </p>
                  <p className="truncate text-[11px] text-slate-500">{a.purpose}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-bold text-slate-900">{formatVnd(a.amount)}</p>
                  <StatusBadge value={a.status} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
        <h2 className="text-sm font-bold text-slate-900">Sao kê gần nhất</h2>
        {(myWallet?.transactions ?? []).length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">Chưa có giao dịch ví.</p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {myWallet!.transactions.slice(0, 10).map((t) => (
              <li key={t.id} className="flex items-start justify-between gap-2 rounded-lg border border-slate-100 px-2.5 py-2 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-800">{TX_LABELS[t.type] ?? t.type}</p>
                  <p className="truncate text-[11px] text-slate-500">{t.note}</p>
                  <p className="text-[10px] text-slate-400">{formatDateVi(t.createdAt)}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className={`font-bold ${t.amount >= 0 ? "text-emerald-700" : "text-rose-600"}`}>
                    {t.amount >= 0 ? "+" : "−"}
                    {formatVnd(Math.abs(t.amount))}
                  </p>
                  <p className="text-[10px] text-slate-500">Dư {formatVnd(t.balanceAfter)}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
