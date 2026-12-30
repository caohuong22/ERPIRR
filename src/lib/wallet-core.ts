import { writeAudit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { nextDocNo } from "@/lib/doc-number";

export class BusinessRuleError extends Error {}

export interface WalletActor {
  id: string;
  name: string;
  role: string;
}

const DENIED = "Bạn không có quyền thực hiện thao tác này với vai trò hiện tại.";

const CLAIM_EXPENSE_CATEGORY: Record<string, string> = {
  XANG_XE: "TRAVEL",
  VAN_CHUYEN: "TRAVEL",
  AN_O: "ACCOMMODATION",
  VT_PHU: "LOCAL_PURCHASE",
  UNG_CONG: "SITE_MISC",
  TIEP_KHACH: "SITE_MISC",
};

export interface AdvanceCoreResult {
  requestId: string;
  requestNo: string;
  projectId: string;
  amount: number;
  purpose: string;
  approved: boolean;
}

export async function reviewAdvanceCore(
  actor: WalletActor,
  requestId: string,
  decision: "APPROVE" | "REJECT",
  rejectReason?: string
): Promise<AdvanceCoreResult> {
  if (actor.role !== "DIRECTOR") throw new BusinessRuleError(DENIED);
  const request = await prisma.cashAdvanceRequest.findUnique({ where: { id: requestId } });
  if (!request) throw new BusinessRuleError("Không tìm thấy đề xuất tạm ứng");

  const approved = decision === "APPROVE";
  const reason = (rejectReason ?? "").trim();
  const updated = await prisma.cashAdvanceRequest.updateMany({
    where: { id: requestId, status: "PENDING" },
    data: {
      status: approved ? "APPROVED" : "REJECTED",
      rejectReason: approved ? null : reason || "Không duyệt",
      approvedBy: actor.name,
      approvedAt: new Date(),
    },
  });
  if (updated.count !== 1) throw new BusinessRuleError("Đề xuất đã được xử lý");

  await writeAudit({
    actor,
    action: approved ? "ADVANCE_APPROVED" : "ADVANCE_REJECTED",
    entityType: "CASH_ADVANCE",
    entityId: request.id,
    projectId: request.projectId,
    summary: `${actor.name} ${approved ? "duyệt" : "từ chối"} đề xuất tạm ứng ${request.requestNo} (${Math.round(request.amount).toLocaleString("vi-VN")} đ)${!approved && reason ? ` — Lý do: ${reason}` : ""}`,
    metadata: { requestNo: request.requestNo, amount: request.amount, decision },
  });

  return {
    requestId: request.id,
    requestNo: request.requestNo,
    projectId: request.projectId,
    amount: request.amount,
    purpose: request.purpose,
    approved,
  };
}

export interface DisburseAdvanceResult {
  requestId: string;
  requestNo: string;
  projectId: string;
  amount: number;
  engineerName: string;
  txnNo: string;
  paymentNo: string;
}

export async function disburseAdvanceCore(
  actor: WalletActor,
  requestId: string
): Promise<DisburseAdvanceResult> {
  if (actor.role !== "ACCOUNTING") throw new BusinessRuleError(DENIED);
  const request = await prisma.cashAdvanceRequest.findUnique({
    where: { id: requestId },
    include: { wallet: { include: { user: true } }, project: true },
  });
  if (!request) throw new BusinessRuleError("Không tìm thấy đề xuất tạm ứng");
  if (request.status !== "APPROVED") {
    throw new BusinessRuleError("Chỉ được giải ngân đề xuất đã được Giám đốc duyệt");
  }

  let txnNo = "";
  let paymentNo = "";
  await prisma.$transaction(async (tx) => {
    const claimed = await tx.cashAdvanceRequest.updateMany({
      where: { id: request.id, status: "APPROVED" },
      data: { status: "DISBURSED", disbursedBy: actor.name, disbursedAt: new Date() },
    });
    if (claimed.count !== 1) {
      throw new BusinessRuleError("Đề xuất đã được xử lý hoặc chưa được Giám đốc duyệt");
    }

    const updatedWallet = await tx.engineerWallet.update({
      where: { id: request.walletId },
      data: { balance: { increment: request.amount } },
    });
    const balanceAfter = updatedWallet.balance;
    txnNo = await nextDocNo(tx, "WT");
    await tx.walletTransaction.create({
      data: {
        txnNo,
        walletId: request.walletId,
        type: "ADVANCE",
        amount: request.amount,
        balanceAfter,
        projectId: request.projectId,
        refType: "ADVANCE_REQUEST",
        refId: request.id,
        note: `Giải ngân ${request.requestNo}: ${request.purpose}`,
        createdBy: actor.name,
      },
    });
    paymentNo = await nextDocNo(tx, "PC");
    await tx.payment.create({
      data: {
        paymentNo,
        direction: "OUTBOUND_AP",
        projectId: request.projectId,
        targetType: "ENGINEER",
        targetName: request.wallet.user.name,
        referenceDocNo: request.requestNo,
        amount: request.amount,
        paymentDate: new Date(),
        notes: `Cấp tạm ứng ví kỹ sư (${request.requestNo})`,
      },
    });
    await writeAudit(
      {
        actor,
        action: "ADVANCE_DISBURSED",
        entityType: "CASH_ADVANCE",
        entityId: request.id,
        projectId: request.projectId,
        summary: `${actor.name} giải ngân ${request.requestNo} cho ${request.wallet.user.name} — ${Math.round(request.amount).toLocaleString("vi-VN")} đ`,
        metadata: { requestNo: request.requestNo, txnNo, paymentNo, amount: request.amount },
      },
      tx
    );
  });

  return {
    requestId: request.id,
    requestNo: request.requestNo,
    projectId: request.projectId,
    amount: request.amount,
    engineerName: request.wallet.user.name,
    txnNo,
    paymentNo,
  };
}

export interface ClaimCoreResult {
  claimId: string;
  claimNo: string;
  projectId: string;
  amount: number;
  categoryName: string;
  engineerName: string;
  approved: boolean;
}

export async function reviewExpenseClaimCore(
  actor: WalletActor,
  claimId: string,
  decision: "APPROVE" | "REJECT",
  rejectReason?: string
): Promise<ClaimCoreResult> {
  if (actor.role !== "DIRECTOR" && actor.role !== "ACCOUNTING") {
    throw new BusinessRuleError(DENIED);
  }
  const claim = await prisma.expenseClaim.findUnique({
    where: { id: claimId },
    include: { category: true, wallet: { include: { user: true } } },
  });
  if (!claim) throw new BusinessRuleError("Không tìm thấy phiếu chi");
  if (claim.status !== "PENDING") throw new BusinessRuleError("Phiếu chi đã được xử lý");

  const reason = (rejectReason ?? "").trim();
  const baseResult = {
    claimId: claim.id,
    claimNo: claim.claimNo,
    projectId: claim.projectId,
    amount: claim.amount,
    categoryName: claim.category.name,
    engineerName: claim.wallet.user.name,
  };

  if (decision === "REJECT") {
    const rejected = await prisma.expenseClaim.updateMany({
      where: { id: claim.id, status: "PENDING" },
      data: {
        status: "REJECTED",
        rejectReason: reason || "Không duyệt",
        approvedBy: actor.name,
        approvedAt: new Date(),
      },
    });
    if (rejected.count !== 1) throw new BusinessRuleError("Phiếu chi đã được xử lý");
    await writeAudit({
      actor,
      action: "EXPENSE_CLAIM_REJECTED",
      entityType: "EXPENSE_CLAIM",
      entityId: claim.id,
      projectId: claim.projectId,
      summary: `${actor.name} từ chối phiếu chi ${claim.claimNo} của ${claim.wallet.user.name} (${Math.round(claim.amount).toLocaleString("vi-VN")} đ)${reason ? ` — Lý do: ${reason}` : ""}`,
      metadata: { claimNo: claim.claimNo, amount: claim.amount },
    });
    return { ...baseResult, approved: false };
  }

  await prisma.$transaction(async (tx) => {
    const claimed = await tx.expenseClaim.updateMany({
      where: { id: claim.id, status: "PENDING" },
      data: { status: "APPROVED", approvedBy: actor.name, approvedAt: new Date() },
    });
    if (claimed.count !== 1) throw new BusinessRuleError("Phiếu chi đã được xử lý");

    const expenseNo = await nextDocNo(tx, "CP");
    const expense = await tx.projectExpense.create({
      data: {
        expenseNo,
        projectId: claim.projectId,
        submittedBy: claim.wallet.user.name,
        expenseCategory: CLAIM_EXPENSE_CATEGORY[claim.category.code] ?? "SITE_MISC",
        description: `${claim.category.name}: ${claim.description}`,
        amount: claim.amount,
        expenseDate: claim.expenseDate,
        status: "APPROVED",
        approvedBy: actor.name,
      },
    });

    const updatedWallet = await tx.engineerWallet.update({
      where: { id: claim.walletId },
      data: { balance: { decrement: claim.amount } },
    });
    const balanceAfter = updatedWallet.balance;
    const txnNo = await nextDocNo(tx, "WT");
    await tx.walletTransaction.create({
      data: {
        txnNo,
        walletId: claim.walletId,
        type: "EXPENSE",
        amount: -claim.amount,
        balanceAfter,
        projectId: claim.projectId,
        refType: "EXPENSE_CLAIM",
        refId: claim.id,
        note: `${claim.claimNo}: ${claim.category.name} - ${claim.description}`,
        createdBy: actor.name,
      },
    });
    await tx.expenseClaim.update({
      where: { id: claim.id },
      data: { projectExpenseId: expense.id },
    });
    await writeAudit(
      {
        actor,
        action: "EXPENSE_CLAIM_APPROVED",
        entityType: "EXPENSE_CLAIM",
        entityId: claim.id,
        projectId: claim.projectId,
        summary: `${actor.name} duyệt phiếu chi ${claim.claimNo} của ${claim.wallet.user.name} — ${claim.category.name}: ${Math.round(claim.amount).toLocaleString("vi-VN")} đ (ghi nhận ${expenseNo})`,
        metadata: {
          claimNo: claim.claimNo,
          expenseNo,
          expenseId: expense.id,
          txnNo,
          amount: claim.amount,
          category: claim.category.name,
        },
      },
      tx
    );
  });

  return { ...baseResult, approved: true };
}
