import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  prismaMock,
  txMock,
  requireRoleMock,
  writeAuditMock,
  revalidatePathMock,
  canAccessMock,
  getProjectMemberRoleMock,
  nextDocNoMock,
} = vi.hoisted(() => {
  const txMock = {
    dailySiteReport: { updateMany: vi.fn(), delete: vi.fn() },
    projectTask: { findUnique: vi.fn(), update: vi.fn() },
    laborTimesheet: { updateMany: vi.fn(), deleteMany: vi.fn() },
    projectExpense: { updateMany: vi.fn(), deleteMany: vi.fn() },
    boqVersion: { updateMany: vi.fn() },
    contract: { updateMany: vi.fn() },
    subcontractProgress: { delete: vi.fn(), create: vi.fn() },
    payment: { deleteMany: vi.fn(), create: vi.fn() },
    supplierPayment: { create: vi.fn() },
    purchaseInvoice: { updateMany: vi.fn() },
    purchaseOrder: { count: vi.fn() },
    purchaseOrderLine: { update: vi.fn() },
    materialRequest: { update: vi.fn() },
    stockMovement: { create: vi.fn() },
    stockBalance: { findFirst: vi.fn(), update: vi.fn(), create: vi.fn() },
  };
  const prismaMock: Record<string, any> = {
    $transaction: vi.fn(),
    notification: { create: vi.fn() },
    user: { findMany: vi.fn() },
  };
  return {
    prismaMock,
    txMock,
    requireRoleMock: vi.fn(),
    writeAuditMock: vi.fn(),
    revalidatePathMock: vi.fn(),
    canAccessMock: vi.fn(),
    getProjectMemberRoleMock: vi.fn(),
    nextDocNoMock: vi.fn(),
  };
});

vi.mock("next/cache", () => ({ revalidatePath: revalidatePathMock }));
vi.mock("@/lib/auth", () => ({
  requireRole: requireRoleMock,
  ACCESS_DENIED_MESSAGE: "Bạn không có quyền thực hiện thao tác này với vai trò hiện tại.",
}));
vi.mock("@/lib/audit", () => ({ writeAudit: writeAuditMock }));
vi.mock("@/lib/db", () => ({ prisma: prismaMock }));
vi.mock("@/lib/project-access", () => ({
  canAccessProject: canAccessMock,
  getProjectMemberRole: getProjectMemberRoleMock,
}));
vi.mock("@/lib/boq", () => ({
  computeProjectBoqAllowance: vi.fn(),
  recalculateBoqVersionTotals: vi.fn(),
}));
vi.mock("@/lib/costing", () => ({ getAveragePurchaseCosts: vi.fn().mockResolvedValue(new Map()) }));
vi.mock("@/lib/doc-number", () => ({ nextDocNo: nextDocNoMock }));
vi.mock("@/lib/domain/irrigation-math", () => ({
  calculateEffectiveBoqQty: (q: number, w: number) => q * (1 + w),
  calculateLaborDayCost: () => 500000,
  convertToBaseQty: (q: number, f = 1) => q * f,
}));
vi.mock("@/lib/storage", () => ({ isSafeUploadPath: () => true }));

import {
  approveDailySiteReportAction,
  deleteDailySiteReportAction,
  rejectDailySiteReportAction,
  reopenDailySiteReportAction,
} from "../actions";
import {
  approveBoqVersionAction,
  deleteSubcontractProgressAction,
} from "../project-crud-actions";
import { recordSubcontractProgressAction } from "../project-actions";

const director = { id: "u-dir", name: "Giám đốc", email: "dir@erpirr.vn", role: "DIRECTOR" };

function fd(fields: Record<string, string>) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  return form;
}

beforeEach(() => {
  vi.resetAllMocks();
  requireRoleMock.mockResolvedValue(director);
  canAccessMock.mockResolvedValue(true);
  getProjectMemberRoleMock.mockResolvedValue("PM");
  prismaMock.$transaction.mockImplementation(
    async (cb: (tx: typeof txMock) => Promise<unknown>) => cb(txMock)
  );
  nextDocNoMock.mockResolvedValue("PC-2026-00001");
  writeAuditMock.mockResolvedValue(undefined);
  prismaMock.user.findMany.mockResolvedValue([{ id: "u-dir", role: "DIRECTOR" }]);
  prismaMock.notification.create.mockResolvedValue({ id: "notif-1" });
  txMock.payment.create.mockResolvedValue({ id: "pay-new" });
  txMock.subcontractProgress.create.mockResolvedValue({ id: "prog-new" });
  prismaMock.dailyWorkLog = { findMany: vi.fn().mockResolvedValue([]) };
});

describe("DSR approval workflow", () => {
  it("duyệt DSR mới cộng tiến độ WBS, duyệt chấm công & chi phí DRAFT", async () => {
    prismaMock.dailySiteReport = {
      findUnique: vi.fn().mockResolvedValue({
        id: "dsr1",
        reportNo: "DSR-2026-00001",
        projectId: "p1",
        status: "SUBMITTED",
        project: { code: "P1", name: "Dự án" },
        workLogs: [{ taskId: "t1", qtyDoneToday: 5 }],
      }),
    };
    txMock.dailySiteReport.updateMany.mockResolvedValue({ count: 1 });
    txMock.projectTask.findUnique.mockResolvedValue({
      id: "t1",
      projectId: "p1",
      targetQty: 10,
      completedQty: 5,
    });

    const res = await approveDailySiteReportAction(fd({ dsrId: "dsr1" }));

    expect(res).toEqual({ ok: true });
    expect(txMock.projectTask.update).toHaveBeenCalledWith({
      where: { id: "t1" },
      data: { completedQty: 10, progressPct: 100, status: "DONE" },
    });
    expect(txMock.laborTimesheet.updateMany).toHaveBeenCalledWith({
      where: { dsrId: "dsr1", approvedBy: null },
      data: { approvedBy: director.name },
    });
    expect(txMock.projectExpense.updateMany).toHaveBeenCalledWith({
      where: { dsrId: "dsr1", status: "DRAFT" },
      data: { status: "APPROVED", approvedBy: director.name },
    });
    expect(writeAuditMock).toHaveBeenCalledWith(
      expect.objectContaining({ action: "DAILY_SITE_REPORT_APPROVED", entityId: "dsr1" }),
      txMock
    );
  });

  it("từ chối DSR chờ duyệt: chuyển REJECTED kèm lý do, không cộng tiến độ", async () => {
    prismaMock.dailySiteReport = {
      findUnique: vi.fn().mockResolvedValue({
        id: "dsr2",
        reportNo: "DSR-2026-00002",
        projectId: "p1",
        status: "SUBMITTED",
        project: { code: "P1" },
      }),
    };
    prismaMock.dailySiteReport.updateMany = vi.fn().mockResolvedValue({ count: 1 });

    const res = await rejectDailySiteReportAction(fd({ dsrId: "dsr2", reason: "Thiếu ảnh" }));

    expect(res).toEqual({ ok: true });
    expect(prismaMock.dailySiteReport.updateMany).toHaveBeenCalledWith({
      where: { id: "dsr2", status: "SUBMITTED" },
      data: { status: "REJECTED", rejectReason: "Thiếu ảnh", approvedBy: null, approvedAt: null },
    });
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
    expect(writeAuditMock).toHaveBeenCalledWith(
      expect.objectContaining({ action: "DAILY_SITE_REPORT_REJECTED" })
    );
  });

  it("chặn PM_SITE tự duyệt DSR do chính mình lập hoặc không phải PM dự án", async () => {
    const pm = { id: "u-pm", name: "CHT A", email: "pm@erpirr.vn", role: "PM_SITE" };
    requireRoleMock.mockResolvedValue(pm);
    prismaMock.dailySiteReport = {
      findUnique: vi.fn().mockResolvedValue({
        id: "dsr-self",
        reportNo: "DSR-2026-00009",
        projectId: "p1",
        status: "SUBMITTED",
        createdBy: "CHT A",
        project: { code: "P1", name: "Dự án" },
        workLogs: [],
      }),
    };

    const selfRes = await approveDailySiteReportAction(fd({ dsrId: "dsr-self" }));
    expect(selfRes.ok).toBe(false);
    if (!selfRes.ok) expect(selfRes.error).toContain("tự duyệt");

    getProjectMemberRoleMock.mockResolvedValue("SUPERVISOR");
    prismaMock.dailySiteReport.findUnique.mockResolvedValue({
      id: "dsr-other",
      reportNo: "DSR-2026-00010",
      projectId: "p1",
      status: "SUBMITTED",
      createdBy: "CHT B",
      project: { code: "P1", name: "Dự án" },
      workLogs: [],
    });
    const nonPmRes = await approveDailySiteReportAction(fd({ dsrId: "dsr-other" }));
    expect(nonPmRes.ok).toBe(false);
    if (!nonPmRes.ok) expect(nonPmRes.error).toContain("PM phụ trách dự án");
  });

  it("xoá DSR chờ duyệt không trừ tiến độ WBS (vì chưa từng cộng)", async () => {
    prismaMock.dailySiteReport = {
      findUnique: vi.fn().mockResolvedValue({
        id: "dsr3",
        reportNo: "DSR-2026-00003",
        projectId: "p1",
        status: "SUBMITTED",
        reportDate: new Date("2026-12-10T00:00:00.000Z"),
        project: { code: "P1" },
        workLogs: [{ taskId: "t1", qtyDoneToday: 5 }],
        timesheets: [],
      }),
    };
    prismaMock.payrollLock = { findUnique: vi.fn().mockResolvedValue(null) };

    const res = await deleteDailySiteReportAction(fd({ dsrId: "dsr3" }));

    expect(res).toEqual({ ok: true });
    expect(txMock.projectTask.update).not.toHaveBeenCalled();
    expect(txMock.dailySiteReport.delete).toHaveBeenCalledWith({ where: { id: "dsr3" } });
  });
});

describe("DSR reopen (unapprove)", () => {
  it("Giám đốc hoàn tác DSR đã duyệt: trừ lại WBS, bỏ duyệt chấm công & chi phí", async () => {
    prismaMock.dailySiteReport = {
      findUnique: vi.fn().mockResolvedValue({
        id: "dsr4",
        reportNo: "DSR-2026-00004",
        projectId: "p1",
        status: "APPROVED",
        reportDate: new Date("2026-12-10T00:00:00.000Z"),
        project: { code: "P1" },
        workLogs: [{ taskId: "t1", qtyDoneToday: 5 }],
        timesheets: [{ id: "ts1", settlementId: null }],
      }),
    };
    prismaMock.payrollLock = { findUnique: vi.fn().mockResolvedValue(null) };
    txMock.dailySiteReport.updateMany.mockResolvedValue({ count: 1 });
    txMock.projectTask.findUnique.mockResolvedValue({
      id: "t1",
      projectId: "p1",
      targetQty: 10,
      completedQty: 10,
      progressPct: 100,
    });

    const res = await reopenDailySiteReportAction(fd({ dsrId: "dsr4" }));

    expect(res).toEqual({ ok: true });
    expect(txMock.dailySiteReport.updateMany).toHaveBeenCalledWith({
      where: { id: "dsr4", status: "APPROVED" },
      data: { status: "SUBMITTED", approvedBy: null, approvedAt: null },
    });
    expect(txMock.projectTask.update).toHaveBeenCalledWith({
      where: { id: "t1" },
      data: { completedQty: 5, progressPct: 50, status: "IN_PROGRESS" },
    });
    expect(txMock.laborTimesheet.updateMany).toHaveBeenCalledWith({
      where: { dsrId: "dsr4" },
      data: { approvedBy: null },
    });
    expect(txMock.projectExpense.updateMany).toHaveBeenCalledWith({
      where: { dsrId: "dsr4", status: "APPROVED" },
      data: { status: "DRAFT", approvedBy: null },
    });
    expect(writeAuditMock).toHaveBeenCalledWith(
      expect.objectContaining({ action: "DAILY_SITE_REPORT_REOPENED" }),
      txMock
    );
  });

  it("chặn hoàn tác DSR trong kỳ lương đã khóa hoặc đã quyết toán", async () => {
    prismaMock.dailySiteReport = {
      findUnique: vi.fn().mockResolvedValue({
        id: "dsr5",
        reportNo: "DSR-2026-00005",
        projectId: "p1",
        status: "APPROVED",
        reportDate: new Date("2026-12-10T00:00:00.000Z"),
        project: { code: "P1" },
        workLogs: [],
        timesheets: [{ id: "ts2", settlementId: "st1" }],
      }),
    };
    prismaMock.payrollLock = { findUnique: vi.fn().mockResolvedValue(null) };

    const res = await reopenDailySiteReportAction(fd({ dsrId: "dsr5" }));

    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain("quyết toán");
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });
});

describe("BOQ version workflow", () => {
  it("duyệt BOQ: chốt APPROVED, đánh dấu bản cũ SUPERSEDED và gắn vào hợp đồng", async () => {
    prismaMock.boqVersion = {
      findUnique: vi.fn().mockResolvedValue({
        id: "bv2",
        projectId: "p1",
        versionNo: 2,
        title: "BOQ v2",
        status: "SUBMITTED",
        totalSellAfterTax: 250000000,
        totalCost: 180000000,
      }),
    };
    txMock.boqVersion.updateMany.mockResolvedValue({ count: 1 });

    const res = await approveBoqVersionAction(fd({ id: "bv2" }));

    expect(res).toEqual({ ok: true });
    expect(txMock.boqVersion.updateMany).toHaveBeenCalledWith({
      where: { id: "bv2", status: "SUBMITTED" },
      data: { status: "APPROVED", approvedBy: director.name, approvedAt: expect.any(Date) },
    });
    expect(txMock.boqVersion.updateMany).toHaveBeenCalledWith({
      where: { projectId: "p1", id: { not: "bv2" }, status: "APPROVED" },
      data: { status: "SUPERSEDED" },
    });
    expect(txMock.contract.updateMany).toHaveBeenCalledWith({
      where: { projectId: "p1" },
      data: { approvedBoqVersionId: "bv2" },
    });
  });
});

describe("subcontract progress controls", () => {
  const order = {
    id: "ord1",
    orderNo: "GK-2026-00001",
    projectId: "p1",
    subcontractorId: "sub-1",
    contractAmount: 100_000_000,
    subcontractor: { name: "Đội A" },
    progressRecords: [{ certifiedAmount: 70_000_000 }],
  };

  it("chặn nghiệm thu vượt giá trị còn lại của giao khoán", async () => {
    prismaMock.subcontractOrder = { findUnique: vi.fn().mockResolvedValue(order) };

    const res = await recordSubcontractProgressAction(
      fd({ projectId: "p1", subcontractOrderId: "ord1", workDonePct: "80", certifiedAmount: "50000000" })
    );

    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain("vượt giá trị còn lại");
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it("trong hạn mức: giữ lại bảo hành theo retentionPct của hợp đồng dự án", async () => {
    prismaMock.subcontractOrder = { findUnique: vi.fn().mockResolvedValue(order) };
    prismaMock.contract = { findFirst: vi.fn().mockResolvedValue({ retentionPct: 0.1 }) };
    nextDocNoMock.mockResolvedValue("PC-2026-00002");

    const res = await recordSubcontractProgressAction(
      fd({ projectId: "p1", subcontractOrderId: "ord1", workDonePct: "90", certifiedAmount: "30000000" })
    );

    expect(res).toEqual({ ok: true });
    expect(txMock.subcontractProgress).toBeDefined();
    expect(txMock.payment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ amount: 27_000_000, direction: "OUTBOUND_AP" }),
    });
  });

  it("tự đối chiếu sản lượng DSR đã duyệt của đúng đội khoán vào linkedWorkLogsQty", async () => {
    prismaMock.subcontractOrder = { findUnique: vi.fn().mockResolvedValue(order) };
    prismaMock.contract = { findFirst: vi.fn().mockResolvedValue({ retentionPct: 0.05 }) };
    prismaMock.dailyWorkLog.findMany.mockResolvedValue([
      { qtyDoneToday: 120 },
      { qtyDoneToday: 80 },
    ]);
    nextDocNoMock.mockResolvedValue("PC-2026-00003");

    const res = await recordSubcontractProgressAction(
      fd({ projectId: "p1", subcontractOrderId: "ord1", workDonePct: "90", certifiedAmount: "30000000" })
    );

    expect(res).toEqual({ ok: true });
    expect(prismaMock.dailyWorkLog.findMany).toHaveBeenCalledWith({
      where: {
        projectId: "p1",
        subcontractorId: order.subcontractorId,
        dsr: { status: "APPROVED" },
      },
      select: { qtyDoneToday: true },
    });
    expect(txMock.subcontractProgress.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ linkedWorkLogsQty: 200 }),
    });
  });

  it("huỷ đợt nghiệm thu xoá phiếu chi thanh toán liên quan", async () => {
    prismaMock.subcontractProgress = {
      findUnique: vi.fn().mockResolvedValue({
        id: "pr1",
        periodNo: 1,
        certifiedAmount: 30_000_000,
        netPayableAmount: 27_000_000,
        paymentId: "pay1",
        subcontractOrder: { projectId: "p1", orderNo: "GK-2026-00001" },
      }),
    };

    const res = await deleteSubcontractProgressAction(fd({ progressId: "pr1" }));

    expect(res).toEqual({ ok: true });
    expect(txMock.subcontractProgress.delete).toHaveBeenCalledWith({ where: { id: "pr1" } });
    expect(txMock.payment.deleteMany).toHaveBeenCalledWith({
      where: { id: "pay1", projectId: "p1" },
    });
  });
});
