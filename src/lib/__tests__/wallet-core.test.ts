import { beforeEach, describe, expect, it, vi } from "vitest";

const { prismaMock, txMock, writeAuditMock } = vi.hoisted(() => {
  const txMock = {
    cashAdvanceRequest: { updateMany: vi.fn() },
    engineerWallet: { update: vi.fn() },
    docSequence: { upsert: vi.fn() },
    walletTransaction: { create: vi.fn() },
    payment: { create: vi.fn() },
    expenseClaim: { updateMany: vi.fn(), update: vi.fn() },
    projectExpense: { create: vi.fn() },
  };
  const prismaMock = {
    cashAdvanceRequest: { findUnique: vi.fn(), updateMany: vi.fn() },
    expenseClaim: { findUnique: vi.fn(), updateMany: vi.fn() },
    $transaction: vi.fn(),
  };
  return { prismaMock, txMock, writeAuditMock: vi.fn() };
});

vi.mock("@/lib/db", () => ({ prisma: prismaMock }));
vi.mock("@/lib/audit", () => ({ writeAudit: writeAuditMock }));

import {
  BusinessRuleError,
  disburseAdvanceCore,
  reviewAdvanceCore,
  reviewExpenseClaimCore,
  type WalletActor,
} from "../wallet-core";

const YEAR = new Date().getFullYear();

const director: WalletActor = { id: "u-dir", name: "Nguyễn Giám Đốc", role: "DIRECTOR" };
const accountant: WalletActor = { id: "u-acc", name: "Trần Kế Toán", role: "ACCOUNTING" };
const engineer: WalletActor = { id: "u-pm", name: "Lê Kỹ Sư", role: "PM_SITE" };

const pendingAdvance = {
  id: "adv-1",
  requestNo: "UT-2026-00001",
  projectId: "proj-1",
  amount: 5_000_000,
  purpose: "Mua vật tư phụ",
  status: "PENDING",
};

const approvedAdvance = {
  ...pendingAdvance,
  status: "APPROVED",
  walletId: "wal-1",
  wallet: { id: "wal-1", user: { name: "Lê Kỹ Sư" } },
  project: { id: "proj-1", name: "Dự án A" },
};

const pendingClaim = {
  id: "clm-1",
  claimNo: "CT-2026-00001",
  projectId: "proj-1",
  amount: 1_200_000,
  description: "Đổ xăng đi công trình",
  expenseDate: new Date("2026-12-01"),
  status: "PENDING",
  walletId: "wal-1",
  category: { code: "XANG_XE", name: "Xăng xe" },
  wallet: { user: { name: "Lê Kỹ Sư" } },
};

beforeEach(() => {
  vi.resetAllMocks();
  prismaMock.$transaction.mockImplementation(
    async (cb: (tx: typeof txMock) => Promise<unknown>) => cb(txMock)
  );
});

describe("reviewAdvanceCore", () => {
  it("chặn vai trò không phải Giám đốc duyệt/từ chối tạm ứng", async () => {
    await expect(reviewAdvanceCore(accountant, "adv-1", "APPROVE")).rejects.toThrow(
      BusinessRuleError
    );
    expect(prismaMock.cashAdvanceRequest.findUnique).not.toHaveBeenCalled();
    expect(prismaMock.cashAdvanceRequest.updateMany).not.toHaveBeenCalled();
    expect(writeAuditMock).not.toHaveBeenCalled();
  });

  it("Giám đốc duyệt tạm ứng: chỉ cập nhật bản ghi PENDING và ghi AuditLog", async () => {
    prismaMock.cashAdvanceRequest.findUnique.mockResolvedValue(pendingAdvance);
    prismaMock.cashAdvanceRequest.updateMany.mockResolvedValue({ count: 1 });

    const result = await reviewAdvanceCore(director, "adv-1", "APPROVE");

    expect(prismaMock.cashAdvanceRequest.updateMany).toHaveBeenCalledWith({
      where: { id: "adv-1", status: "PENDING" },
      data: expect.objectContaining({
        status: "APPROVED",
        rejectReason: null,
        approvedBy: director.name,
        approvedAt: expect.any(Date),
      }),
    });
    expect(result).toMatchObject({
      requestId: "adv-1",
      requestNo: "UT-2026-00001",
      projectId: "proj-1",
      amount: 5_000_000,
      approved: true,
    });
    expect(writeAuditMock).toHaveBeenCalledTimes(1);
    expect(writeAuditMock.mock.calls[0][0]).toMatchObject({
      action: "ADVANCE_APPROVED",
      entityType: "CASH_ADVANCE",
      entityId: "adv-1",
      projectId: "proj-1",
    });
  });

  it("từ chối tạm ứng: lý do mặc định 'Không duyệt' khi bỏ trống, và trim lý do nhập", async () => {
    prismaMock.cashAdvanceRequest.findUnique.mockResolvedValue(pendingAdvance);
    prismaMock.cashAdvanceRequest.updateMany.mockResolvedValue({ count: 1 });

    const blank = await reviewAdvanceCore(director, "adv-1", "REJECT", "   ");
    expect(blank.approved).toBe(false);
    expect(prismaMock.cashAdvanceRequest.updateMany).toHaveBeenLastCalledWith({
      where: { id: "adv-1", status: "PENDING" },
      data: expect.objectContaining({ status: "REJECTED", rejectReason: "Không duyệt" }),
    });

    writeAuditMock.mockClear();
    await reviewAdvanceCore(director, "adv-1", "REJECT", "  Thiếu chứng từ ");
    expect(prismaMock.cashAdvanceRequest.updateMany).toHaveBeenLastCalledWith({
      where: { id: "adv-1", status: "PENDING" },
      data: expect.objectContaining({ status: "REJECTED", rejectReason: "Thiếu chứng từ" }),
    });
    expect(writeAuditMock.mock.calls[0][0]).toMatchObject({ action: "ADVANCE_REJECTED" });
  });

  it("báo lỗi khi đề xuất đã được xử lý đồng thời (update count = 0)", async () => {
    prismaMock.cashAdvanceRequest.findUnique.mockResolvedValue(pendingAdvance);
    prismaMock.cashAdvanceRequest.updateMany.mockResolvedValue({ count: 0 });

    await expect(reviewAdvanceCore(director, "adv-1", "APPROVE")).rejects.toThrow(
      "Đề xuất đã được xử lý"
    );
    expect(writeAuditMock).not.toHaveBeenCalled();
  });
});

describe("disburseAdvanceCore", () => {
  it("chỉ Kế toán được giải ngân; vai trò khác bị chặn trước khi đọc DB", async () => {
    await expect(disburseAdvanceCore(director, "adv-1")).rejects.toThrow(BusinessRuleError);
    expect(prismaMock.cashAdvanceRequest.findUnique).not.toHaveBeenCalled();
  });

  it("từ chối giải ngân đề xuất chưa được Giám đốc duyệt", async () => {
    prismaMock.cashAdvanceRequest.findUnique.mockResolvedValue({
      ...approvedAdvance,
      status: "PENDING",
    });

    await expect(disburseAdvanceCore(accountant, "adv-1")).rejects.toThrow(
      "Chỉ được giải ngân đề xuất đã được Giám đốc duyệt"
    );
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it("giải ngân thành công: cộng ví, tạo giao dịch ADVANCE, phiếu chi OUTBOUND_AP và AuditLog", async () => {
    prismaMock.cashAdvanceRequest.findUnique.mockResolvedValue(approvedAdvance);
    txMock.cashAdvanceRequest.updateMany.mockResolvedValue({ count: 1 });
    txMock.engineerWallet.update.mockResolvedValue({ balance: 10_500_000 });
    txMock.docSequence.upsert
      .mockResolvedValueOnce({ value: 7 })
      .mockResolvedValueOnce({ value: 12 });

    const result = await disburseAdvanceCore(accountant, "adv-1");

    expect(txMock.cashAdvanceRequest.updateMany).toHaveBeenCalledWith({
      where: { id: "adv-1", status: "APPROVED" },
      data: expect.objectContaining({
        status: "DISBURSED",
        disbursedBy: accountant.name,
        disbursedAt: expect.any(Date),
      }),
    });
    expect(txMock.engineerWallet.update).toHaveBeenCalledWith({
      where: { id: "wal-1" },
      data: { balance: { increment: 5_000_000 } },
    });
    expect(result).toMatchObject({
      requestId: "adv-1",
      requestNo: "UT-2026-00001",
      projectId: "proj-1",
      amount: 5_000_000,
      engineerName: "Lê Kỹ Sư",
      txnNo: `WT-${YEAR}-00007`,
      paymentNo: `PC-${YEAR}-00012`,
    });
    expect(txMock.walletTransaction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        txnNo: `WT-${YEAR}-00007`,
        walletId: "wal-1",
        type: "ADVANCE",
        amount: 5_000_000,
        balanceAfter: 10_500_000,
        projectId: "proj-1",
        refType: "ADVANCE_REQUEST",
        refId: "adv-1",
        createdBy: accountant.name,
      }),
    });
    expect(txMock.payment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        paymentNo: `PC-${YEAR}-00012`,
        direction: "OUTBOUND_AP",
        projectId: "proj-1",
        targetType: "ENGINEER",
        targetName: "Lê Kỹ Sư",
        referenceDocNo: "UT-2026-00001",
        amount: 5_000_000,
      }),
    });
    expect(writeAuditMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "ADVANCE_DISBURSED",
        entityType: "CASH_ADVANCE",
        entityId: "adv-1",
        projectId: "proj-1",
      }),
      txMock
    );
  });

  it("chống giải ngân trùng: update count = 0 thì không cộng ví, không tạo phiếu", async () => {
    prismaMock.cashAdvanceRequest.findUnique.mockResolvedValue(approvedAdvance);
    txMock.cashAdvanceRequest.updateMany.mockResolvedValue({ count: 0 });

    await expect(disburseAdvanceCore(accountant, "adv-1")).rejects.toThrow(
      "Đề xuất đã được xử lý hoặc chưa được Giám đốc duyệt"
    );
    expect(txMock.engineerWallet.update).not.toHaveBeenCalled();
    expect(txMock.walletTransaction.create).not.toHaveBeenCalled();
    expect(txMock.payment.create).not.toHaveBeenCalled();
    expect(writeAuditMock).not.toHaveBeenCalled();
  });
});

describe("reviewExpenseClaimCore", () => {
  it("chặn vai trò không có quyền duyệt/từ chối phiếu chi", async () => {
    await expect(reviewExpenseClaimCore(engineer, "clm-1", "APPROVE")).rejects.toThrow(
      BusinessRuleError
    );
    expect(prismaMock.expenseClaim.findUnique).not.toHaveBeenCalled();
  });

  it("báo lỗi khi phiếu chi không còn ở trạng thái PENDING", async () => {
    prismaMock.expenseClaim.findUnique.mockResolvedValue({ ...pendingClaim, status: "APPROVED" });

    await expect(reviewExpenseClaimCore(director, "clm-1", "APPROVE")).rejects.toThrow(
      "Phiếu chi đã được xử lý"
    );
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it("từ chối phiếu chi: cập nhật REJECTED, lưu lý do và AuditLog (không mở transaction)", async () => {
    prismaMock.expenseClaim.findUnique.mockResolvedValue(pendingClaim);
    prismaMock.expenseClaim.updateMany.mockResolvedValue({ count: 1 });

    const result = await reviewExpenseClaimCore(accountant, "clm-1", "REJECT", "  Sai hóa đơn ");

    expect(prismaMock.expenseClaim.updateMany).toHaveBeenCalledWith({
      where: { id: "clm-1", status: "PENDING" },
      data: expect.objectContaining({
        status: "REJECTED",
        rejectReason: "Sai hóa đơn",
        approvedBy: accountant.name,
      }),
    });
    expect(result).toMatchObject({
      claimId: "clm-1",
      claimNo: "CT-2026-00001",
      approved: false,
      amount: 1_200_000,
      categoryName: "Xăng xe",
    });
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
    expect(writeAuditMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "EXPENSE_CLAIM_REJECTED",
        entityId: "clm-1",
        projectId: "proj-1",
      })
    );
  });

  it("duyệt phiếu chi: tạo ProjectExpense, trừ ví, ghi giao dịch âm, gắn projectExpenseId và AuditLog", async () => {
    prismaMock.expenseClaim.findUnique.mockResolvedValue(pendingClaim);
    txMock.expenseClaim.updateMany.mockResolvedValue({ count: 1 });
    txMock.projectExpense.create.mockResolvedValue({ id: "exp-1" });
    txMock.engineerWallet.update.mockResolvedValue({ balance: 3_800_000 });
    txMock.docSequence.upsert
      .mockResolvedValueOnce({ value: 3 })
      .mockResolvedValueOnce({ value: 9 });

    const result = await reviewExpenseClaimCore(accountant, "clm-1", "APPROVE");

    expect(txMock.expenseClaim.updateMany).toHaveBeenCalledWith({
      where: { id: "clm-1", status: "PENDING" },
      data: expect.objectContaining({
        status: "APPROVED",
        approvedBy: accountant.name,
        approvedAt: expect.any(Date),
      }),
    });
    expect(txMock.projectExpense.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        expenseNo: `CP-${YEAR}-00003`,
        projectId: "proj-1",
        submittedBy: "Lê Kỹ Sư",
        expenseCategory: "TRAVEL",
        description: "Xăng xe: Đổ xăng đi công trình",
        amount: 1_200_000,
        expenseDate: pendingClaim.expenseDate,
        status: "APPROVED",
        approvedBy: accountant.name,
      }),
    });
    expect(txMock.engineerWallet.update).toHaveBeenCalledWith({
      where: { id: "wal-1" },
      data: { balance: { decrement: 1_200_000 } },
    });
    expect(txMock.walletTransaction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        txnNo: `WT-${YEAR}-00009`,
        walletId: "wal-1",
        type: "EXPENSE",
        amount: -1_200_000,
        balanceAfter: 3_800_000,
        projectId: "proj-1",
        refType: "EXPENSE_CLAIM",
        refId: "clm-1",
      }),
    });
    expect(txMock.expenseClaim.update).toHaveBeenCalledWith({
      where: { id: "clm-1" },
      data: { projectExpenseId: "exp-1" },
    });
    expect(result).toMatchObject({ claimId: "clm-1", approved: true });
    expect(writeAuditMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "EXPENSE_CLAIM_APPROVED",
        entityType: "EXPENSE_CLAIM",
        entityId: "clm-1",
        projectId: "proj-1",
      }),
      txMock
    );
  });

  it("mã danh mục chi lạ được gom vào SITE_MISC", async () => {
    prismaMock.expenseClaim.findUnique.mockResolvedValue({
      ...pendingClaim,
      category: { code: "KHAC", name: "Chi khác" },
    });
    txMock.expenseClaim.updateMany.mockResolvedValue({ count: 1 });
    txMock.projectExpense.create.mockResolvedValue({ id: "exp-2" });
    txMock.engineerWallet.update.mockResolvedValue({ balance: 0 });
    txMock.docSequence.upsert.mockResolvedValue({ value: 1 });

    await reviewExpenseClaimCore(director, "clm-1", "APPROVE");

    expect(txMock.projectExpense.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ expenseCategory: "SITE_MISC" }),
    });
  });

  it("chống duyệt trùng: update count = 0 thì không tạo chi phí và không trừ ví", async () => {
    prismaMock.expenseClaim.findUnique.mockResolvedValue(pendingClaim);
    txMock.expenseClaim.updateMany.mockResolvedValue({ count: 0 });

    await expect(reviewExpenseClaimCore(director, "clm-1", "APPROVE")).rejects.toThrow(
      "Phiếu chi đã được xử lý"
    );
    expect(txMock.projectExpense.create).not.toHaveBeenCalled();
    expect(txMock.engineerWallet.update).not.toHaveBeenCalled();
    expect(txMock.walletTransaction.create).not.toHaveBeenCalled();
    expect(writeAuditMock).not.toHaveBeenCalled();
  });
});
