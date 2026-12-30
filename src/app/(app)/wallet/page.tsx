import { redirect } from "next/navigation";
import { Wallet } from "lucide-react";
import { WalletForms } from "@/components/wallet-forms";
import { WalletLibrary } from "@/components/wallet-library";
import {
  AdvancesGrid,
  ClaimsGrid,
  TransfersGrid,
  WalletBalancesGrid,
  WalletTransactionsGrid,
  type AdvanceGridRow,
  type ClaimGridRow,
  type TransferGridRow,
  type WalletBalanceGridRow,
  type WalletTxGridRow,
} from "@/components/wallet-grids";
import { getSession } from "@/lib/auth";
import { formatVnd } from "@/lib/format";
import { getAccessibleProjectIds } from "@/lib/project-access";
import { getWalletWorkspace } from "@/lib/queries/erp-queries";
import { ROLE_LABELS } from "@/lib/roles";

export const dynamic = "force-dynamic";

export default async function WalletPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const role = session.user.role;
  const accessibleProjectIds = await getAccessibleProjectIds(session.user);
  const data = await getWalletWorkspace(session.user, accessibleProjectIds);
  const {
    projects,
    categories,
    contentTemplates,
    wallets,
    advances,
    claims,
    transfers,
    targetUsers,
    myWallet,
    walletTransactions,
  } = data;

  const isDirector = role === "DIRECTOR";
  const isAccounting = role === "ACCOUNTING";
  const canReview = isDirector || isAccounting;

  const myPendingAdvance = advances
    .filter((a) => a.walletId === myWallet?.id && a.status === "PENDING")
    .reduce((s, a) => s + a.amount, 0);
  const myPendingClaims = claims
    .filter((c) => c.walletId === myWallet?.id && c.status === "PENDING")
    .reduce((s, c) => s + c.amount, 0);
  const totalCompanyBalance = wallets.reduce((s, w) => s + w.balance, 0);
  const pendingAdvanceCount = advances.filter((a) => a.status === "PENDING").length;
  const pendingClaimCount = claims.filter((c) => c.status === "PENDING").length;
  const overdueClaims = claims.filter(
    (c) => c.status === "PENDING" && Date.now() - new Date(c.createdAt).getTime() > 15 * 86400000
  ).length;

  const advanceRows: AdvanceGridRow[] = advances.map((a) => ({
    id: a.id,
    requestNo: a.requestNo,
    engineerName: a.wallet.user.name,
    projectCode: a.project.code,
    projectName: a.project.name,
    amount: a.amount,
    purpose: a.purpose,
    status: a.status,
    rejectReason: a.rejectReason,
    approvedBy: a.approvedBy,
    disbursedBy: a.disbursedBy,
    createdAt: a.createdAt.toISOString(),
  }));

  const claimRows: ClaimGridRow[] = claims.map((c) => ({
    id: c.id,
    claimNo: c.claimNo,
    engineerName: c.wallet.user.name,
    projectCode: c.project.code,
    projectName: c.project.name,
    categoryName: c.category.name,
    amount: c.amount,
    description: c.description,
    expenseDate: c.expenseDate.toISOString(),
    status: c.status,
    receiptPath: c.receiptPath,
    rejectReason: c.rejectReason,
    approvedBy: c.approvedBy,
  }));

  const transferRows: TransferGridRow[] = transfers.map((t) => ({
    id: t.id,
    transferNo: t.transferNo,
    fromName: t.fromWallet.user.name,
    toUserId: t.toWallet.user.id,
    toName: t.toWallet.user.name,
    amount: t.amount,
    note: t.note,
    status: t.status,
    createdBy: t.createdBy,
    acceptedBy: t.acceptedBy,
    createdAt: t.createdAt.toISOString(),
  }));

  const txRows: WalletTxGridRow[] = walletTransactions.map((t) => ({
    id: t.id,
    txnNo: t.txnNo,
    engineerName: t.wallet.user.name,
    type: t.type,
    amount: t.amount,
    balanceAfter: t.balanceAfter,
    projectCode: t.project?.code ?? null,
    note: t.note,
    createdBy: t.createdBy,
    createdAt: t.createdAt.toISOString(),
    voidedAt: t.voidedAt ? t.voidedAt.toISOString() : null,
    voidedBy: t.voidedBy,
  }));

  const balanceRows: WalletBalanceGridRow[] = wallets.map((w) => ({
    id: w.id,
    engineerName: w.user.name,
    email: w.user.email,
    roleKey: w.user.role,
    roleLabel: ROLE_LABELS[w.user.role] ?? w.user.role,
    balance: w.balance,
    advanceLimit: w.advanceLimit,
    utilizationPct:
      w.advanceLimit > 0
        ? Math.round((Math.max(0, w.balance) / w.advanceLimit) * 1000) / 10
        : 0,
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Ví tạm ứng Kỹ sư &amp; Kiểm soát Thu chi Hiện trường
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Quy trình khép kín: Đề xuất tạm ứng → Giám đốc duyệt → Kế toán giải ngân → Kỹ sư khai báo chi có
          chứng từ → Kế toán duyệt (trừ ví &amp; cộng chi phí công trình) → Hoàn ứng / Chuyển quỹ ngang.
          Smart Grid hỗ trợ chọn nhiều dòng, duyệt 1 chạm / hàng loạt và xuất Excel.
        </p>
      </div>

      {/* Summary cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Số dư ví của tôi</span>
            <Wallet className="h-5 w-5 text-emerald-600" />
          </div>
          <p className={`mt-2 text-2xl font-bold ${(myWallet?.balance ?? 0) < 0 ? "text-rose-600" : "text-slate-900"}`}>
            {formatVnd(myWallet?.balance ?? 0)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {(myWallet?.balance ?? 0) < 0
              ? "Kỹ sư đang chi tiền túi — công ty cần hoàn lại"
              : "Kỹ sư đang cầm tiền tạm ứng của công ty"}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Đang chờ duyệt (ví tôi)</span>
          <p className="mt-2 text-2xl font-bold text-amber-600">{formatVnd(myPendingAdvance + myPendingClaims)}</p>
          <p className="mt-1 text-xs text-slate-500">
            Tạm ứng chờ duyệt {formatVnd(myPendingAdvance)} • Chi chờ duyệt {formatVnd(myPendingClaims)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Hạn mức tạm ứng của tôi</span>
          <p className="mt-2 text-2xl font-bold text-slate-900">{formatVnd(myWallet?.advanceLimit ?? 0)}</p>
          <p className="mt-1 text-xs text-slate-500">Trần tạm ứng Giám đốc/Kế toán cấu hình cho ví</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            {role === "DIRECTOR" || role === "ACCOUNTING" ? "Tổng số dư ví toàn công ty" : "Tổng số dư ví của tôi"}
          </span>
          <p className={`mt-2 text-2xl font-bold ${totalCompanyBalance < 0 ? "text-rose-600" : "text-emerald-700"}`}>
            {formatVnd(totalCompanyBalance)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Chờ duyệt: {pendingAdvanceCount} tạm ứng • {pendingClaimCount} phiếu chi
          </p>
        </div>
      </div>

      {overdueClaims > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-800">
          ⚠ Có {overdueClaims} phiếu chi đang chờ duyệt quá 15 ngày — cần xử lý để tránh treo chứng từ.
        </div>
      )}

      <WalletForms
        projects={projects}
        categories={categories}
        contentTemplates={contentTemplates}
        targetUsers={targetUsers}
        wallets={wallets.map((w) => ({ id: w.id, balance: w.balance, user: { id: w.user.id, name: w.user.name } }))}
        role={role}
        currentUserId={session.user.id}
      />

      <WalletLibrary
        categories={categories}
        templates={contentTemplates}
        canManageCategories={canReview}
        canManageTemplates={canReview}
      />

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-slate-900">
          Đề xuất tạm ứng ({advances.length})
        </h2>
        <AdvancesGrid rows={advanceRows} isDirector={isDirector} isAccounting={isAccounting} />
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-slate-900">
          Phiếu khai báo chi ({claims.length})
        </h2>
        <ClaimsGrid rows={claimRows} canReview={canReview} />
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-slate-900">
          Lệnh chuyển quỹ ngang giữa kỹ sư ({transfers.length})
        </h2>
        <TransfersGrid
          rows={transferRows}
          currentUserId={session.user.id}
          isDirector={isDirector}
          isAccounting={isAccounting}
        />
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-slate-900">
          Sổ cái giao dịch ví ({walletTransactions.length} giao dịch gần nhất)
        </h2>
        <WalletTransactionsGrid rows={txRows} canVoid={isDirector || isAccounting} />
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-slate-900">
          Tổng hợp công nợ tạm ứng các kỹ sư
        </h2>
        <WalletBalancesGrid rows={balanceRows} />
      </section>
    </div>
  );
}
