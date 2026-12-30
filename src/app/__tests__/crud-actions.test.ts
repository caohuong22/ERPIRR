import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  prismaMock,
  txMock,
  requireRoleMock,
  writeAuditMock,
  revalidatePathMock,
  canAccessMock,
  recalcMock,
  nextDocNoMock,
  calcEffectiveMock,
} = vi.hoisted(() => {
  const txMock = {
    itemUomConversion: { findFirst: vi.fn(), update: vi.fn(), create: vi.fn(), deleteMany: vi.fn() },
    itemKitComponent: { deleteMany: vi.fn() },
    item: { update: vi.fn(), delete: vi.fn() },
    stockMovement: { create: vi.fn() },
    stockBalance: { findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn(), create: vi.fn() },
    variationOrder: { updateMany: vi.fn(), create: vi.fn() },
    contract: { update: vi.fn() },
    projectBudget: { findFirst: vi.fn(), update: vi.fn() },
    boqLine: { update: vi.fn(), delete: vi.fn() },
    auditLog: { create: vi.fn() },
    projectTask: { findUnique: vi.fn(), update: vi.fn() },
    projectExpense: { deleteMany: vi.fn() },
    laborTimesheet: { deleteMany: vi.fn() },
    dailySiteReport: { delete: vi.fn() },
  };
  const prismaMock: Record<string, any> = {
    $transaction: vi.fn(),
    docSequence: { upsert: vi.fn() },
  };
  return {
    prismaMock,
    txMock,
    requireRoleMock: vi.fn(),
    writeAuditMock: vi.fn(),
    revalidatePathMock: vi.fn(),
    canAccessMock: vi.fn(),
    recalcMock: vi.fn(),
    nextDocNoMock: vi.fn(),
    calcEffectiveMock: vi.fn((qty: number, wastage: number) => Math.round(qty * (1 + wastage) * 1000) / 1000),
  };
});

vi.mock("next/cache", () => ({ revalidatePath: revalidatePathMock }));
vi.mock("@/lib/auth", () => ({
  requireRole: requireRoleMock,
  ACCESS_DENIED_MESSAGE: "Bạn không có quyền thực hiện thao tác này với vai trò hiện tại.",
}));
vi.mock("@/lib/audit", () => ({ writeAudit: writeAuditMock }));
vi.mock("@/lib/db", () => ({ prisma: prismaMock }));
vi.mock("@/lib/project-access", () => ({ canAccessProject: canAccessMock }));
vi.mock("@/lib/boq", () => ({
  recalculateBoqVersionTotals: recalcMock,
  computeProjectBoqAllowance: vi.fn(),
}));
vi.mock("@/lib/storage", () => ({ isSafeUploadPath: () => true }));
vi.mock("@/lib/doc-number", () => ({ nextDocNo: nextDocNoMock }));
vi.mock("@/lib/domain/irrigation-math", () => ({
  calculateEffectiveBoqQty: calcEffectiveMock,
  convertToBaseQty: (q: number, f = 1) => q * f,
}));

import {
  adjustStockAction,
  createWarehouseAction,
  deleteCatalogItemAction,
  updateCatalogItemAction,
} from "../warehouse-actions";
import {
  approveVariationOrderAction,
  deleteProjectTaskAction,
  deleteZoneAction,
  rejectVariationOrderAction,
  updateBoqLineAction,
  updateZoneAction,
} from "../project-crud-actions";
import { deleteDailySiteReportAction } from "../actions";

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
  prismaMock.$transaction.mockImplementation(
    async (cb: (tx: typeof txMock) => Promise<unknown>) => cb(txMock)
  );
  nextDocNoMock.mockResolvedValue("KK-2026-00001");
  revalidatePathMock.mockReturnValue(undefined);
  writeAuditMock.mockResolvedValue(undefined);
});

describe("warehouse-actions", () => {
  it("updateCatalogItemAction cập nhật vật tư & quy đổi đóng gói", async () => {
    (prismaMock as unknown as { item: { findUnique: ReturnType<typeof vi.fn> } }).item = {
      findUnique: vi.fn().mockResolvedValue({ id: "it1", sku: "PIPE-25", name: "Ống cũ", baseUom: "m", standardCost: 1000, listPrice: 2000 }),
    };
    txMock.itemUomConversion.findFirst.mockResolvedValue(null);
    txMock.item.update.mockResolvedValue({});

    const res = await updateCatalogItemAction(
      fd({
        id: "it1",
        name: "Ống HDPE Ø25 mới",
        category: "PIPE",
        brand: "Tiền Phong",
        baseUom: "m",
        standardCost: "15000",
        listPrice: "20000",
        packUomName: "Cuộn 200m",
        packFactorToBase: "200",
      })
    );

    expect(res).toEqual({ ok: true });
    expect(txMock.item.update).toHaveBeenCalledWith({
      where: { id: "it1" },
      data: expect.objectContaining({ name: "Ống HDPE Ø25 mới", standardCost: 15000, listPrice: 20000 }),
    });
    expect(txMock.itemUomConversion.create).toHaveBeenCalledWith({
      data: { itemId: "it1", uomName: "Cuộn 200m", factorToBase: 200, isDefaultPurchase: true },
    });
    expect(writeAuditMock).toHaveBeenCalledWith(expect.objectContaining({ action: "ITEM_UPDATED" }));
  });

  it("deleteCatalogItemAction chặn xoá khi vật tư đã phát sinh dữ liệu", async () => {
    const itemMock = { findUnique: vi.fn().mockResolvedValue({ id: "it1", sku: "PIPE-25", name: "Ống" }) };
    (prismaMock as unknown as Record<string, unknown>).item = itemMock;
    (prismaMock as unknown as Record<string, unknown>).boqLine = { count: vi.fn().mockResolvedValue(2) };
    (prismaMock as unknown as Record<string, unknown>).stockMovementLine = { count: vi.fn().mockResolvedValue(0) };
    (prismaMock as unknown as Record<string, unknown>).stockBalance = { count: vi.fn().mockResolvedValue(0) };
    (prismaMock as unknown as Record<string, unknown>).materialRequestLine = { count: vi.fn().mockResolvedValue(0) };
    (prismaMock as unknown as Record<string, unknown>).purchaseOrderLine = { count: vi.fn().mockResolvedValue(0) };
    (prismaMock as unknown as Record<string, unknown>).itemKitComponent = { count: vi.fn().mockResolvedValue(0) };
    (prismaMock as unknown as Record<string, unknown>).itemSubstitute = { count: vi.fn().mockResolvedValue(0) };

    const res = await deleteCatalogItemAction(fd({ id: "it1" }));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain("không thể xoá");
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it("createWarehouseAction: kho công trình bắt buộc gắn dự án; tạo thành công khi hợp lệ", async () => {
    const whMock = { findUnique: vi.fn() };
    (prismaMock as unknown as Record<string, unknown>).warehouse = whMock;
    const missingProject = await createWarehouseAction(
      fd({ code: "kho-prj02", name: "Kho CT", warehouseType: "SITE" })
    );
    expect(missingProject).toEqual({ ok: false, error: "Kho công trình phải gắn với dự án" });

    (prismaMock as unknown as Record<string, unknown>).project = {
      findUnique: vi.fn().mockResolvedValue({ id: "p1" }),
    };
    whMock.findUnique.mockResolvedValue(null);
    (prismaMock as unknown as Record<string, unknown>).warehouse = {
      findUnique: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({ id: "w2", code: "KHO-PRJ02", name: "Kho CT", warehouseType: "SITE", projectId: "p1" }),
    };
    const res = await createWarehouseAction(
      fd({ code: "kho-prj02", name: "Kho CT", warehouseType: "SITE", projectId: "p1" })
    );
    expect(res).toEqual({ ok: true });
    expect((prismaMock as unknown as { warehouse: { create: ReturnType<typeof vi.fn> } }).warehouse.create).toHaveBeenCalledWith({
      data: { code: "KHO-PRJ02", name: "Kho CT", warehouseType: "SITE", projectId: "p1" },
    });
  });

  it("adjustStockAction tạo phiếu KK và cập nhật tồn kho theo chênh lệch", async () => {
    (prismaMock as unknown as Record<string, unknown>).warehouse = {
      findUnique: vi.fn().mockResolvedValue({ id: "w1", code: "KHO-TONG" }),
    };
    (prismaMock as unknown as Record<string, unknown>).item = {
      findUnique: vi.fn().mockResolvedValue({ id: "it1", sku: "PIPE-25", name: "Ống", baseUom: "m", standardCost: 15000 }),
    };
    txMock.stockBalance.findFirst.mockResolvedValue({ id: "bal1", onHandBaseQty: 100, reservedBaseQty: 0 });
    txMock.stockBalance.updateMany.mockResolvedValue({ count: 1 });
    txMock.stockMovement.create.mockResolvedValue({});

    const res = await adjustStockAction(
      fd({ warehouseId: "w1", itemId: "it1", newQty: "85", notes: "Kiểm kê tháng" })
    );
    expect(res.ok).toBe(true);
    expect(nextDocNoMock).toHaveBeenCalledWith(txMock, "KK");
    expect(txMock.stockMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        docNo: "KK-2026-00001",
        movementType: "ADJUST",
        fromWarehouseId: "w1",
        toWarehouseId: null,
        lines: {
          create: [
            expect.objectContaining({ itemId: "it1", baseQty: 15, inputQty: 15, totalCost: 225000 }),
          ],
        },
      }),
    });
    expect(txMock.stockBalance.updateMany).toHaveBeenCalledWith({
      where: { id: "bal1", onHandBaseQty: 100 },
      data: { onHandBaseQty: 85 },
    });
  });

  it("adjustStockAction báo lỗi khi tồn không đổi", async () => {
    (prismaMock as unknown as Record<string, unknown>).warehouse = {
      findUnique: vi.fn().mockResolvedValue({ id: "w1", code: "KHO-TONG" }),
    };
    (prismaMock as unknown as Record<string, unknown>).item = {
      findUnique: vi.fn().mockResolvedValue({ id: "it1", sku: "PIPE-25", name: "Ống", baseUom: "m", standardCost: 15000 }),
    };
    txMock.stockBalance.findFirst.mockResolvedValue({ id: "bal1", onHandBaseQty: 100, reservedBaseQty: 0 });
    const res = await adjustStockAction(fd({ warehouseId: "w1", itemId: "it1", newQty: "100" }));
    expect(res).toEqual({ ok: false, error: "Tồn kho thực tế không thay đổi so với hệ thống." });
    expect(txMock.stockMovement.create).not.toHaveBeenCalled();
  });

  it("adjustStockAction chặn điều chỉnh thấp hơn lượng đang giữ chỗ", async () => {
    (prismaMock as unknown as Record<string, unknown>).warehouse = {
      findUnique: vi.fn().mockResolvedValue({ id: "w1", code: "KHO-TONG" }),
    };
    (prismaMock as unknown as Record<string, unknown>).item = {
      findUnique: vi.fn().mockResolvedValue({ id: "it1", sku: "PIPE-25", name: "Ống", baseUom: "m", standardCost: 15000 }),
    };
    txMock.stockBalance.findFirst.mockResolvedValue({ id: "bal1", onHandBaseQty: 100, reservedBaseQty: 60 });
    const res = await adjustStockAction(fd({ warehouseId: "w1", itemId: "it1", newQty: "50" }));
    expect(res).toEqual({
      ok: false,
      error: "Không thể điều chỉnh tồn thấp hơn lượng đang giữ chỗ (60 m).",
    });
    expect(txMock.stockBalance.updateMany).not.toHaveBeenCalled();
    expect(txMock.stockMovement.create).not.toHaveBeenCalled();
  });
});

describe("project-crud-actions", () => {
  it("updateZoneAction cập nhật Zone và chặn trùng mã Zone", async () => {
    (prismaMock as unknown as Record<string, unknown>).irrigationZone = {
      findUnique: vi.fn().mockResolvedValue({ id: "z1", projectId: "p1", zoneCode: "Z01", zoneName: "Zone cũ" }),
      update: vi.fn().mockResolvedValue({}),
    };
    const res = await updateZoneAction(
      fd({
        id: "z1",
        zoneCode: "z01",
        zoneName: "Zone mới",
        areaM2: "500",
        emitterType: "SPRAY",
        designFlowM3h: "4.2",
        workingPressureBar: "2.5",
        valveSize: "Ø27",
        controllerStationNo: "1",
        scheduleNote: "05:30",
      })
    );
    expect(res).toEqual({ ok: true });
    expect((prismaMock as unknown as { irrigationZone: { update: ReturnType<typeof vi.fn> } }).irrigationZone.update).toHaveBeenCalledWith({
      where: { id: "z1" },
      data: expect.objectContaining({ zoneCode: "Z01", zoneName: "Zone mới", emitterType: "SPRAY" }),
    });
    expect(writeAuditMock).toHaveBeenCalledWith(expect.objectContaining({ action: "ZONE_UPDATED" }));
  });

  it("deleteZoneAction chặn xoá Zone đã dùng trong BOQ", async () => {
    (prismaMock as unknown as Record<string, unknown>).irrigationZone = {
      findUnique: vi.fn().mockResolvedValue({ id: "z1", projectId: "p1", zoneCode: "Z01", zoneName: "Zone 1" }),
    };
    (prismaMock as unknown as Record<string, unknown>).boqLine = { count: vi.fn().mockResolvedValue(1) };
    (prismaMock as unknown as Record<string, unknown>).projectTask = { count: vi.fn().mockResolvedValue(0) };
    (prismaMock as unknown as Record<string, unknown>).dailyWorkLog = { count: vi.fn().mockResolvedValue(0) };
    (prismaMock as unknown as Record<string, unknown>).qaqcForm = { count: vi.fn().mockResolvedValue(0) };
    (prismaMock as unknown as Record<string, unknown>).materialRequestLine = { count: vi.fn().mockResolvedValue(0) };
    (prismaMock as unknown as Record<string, unknown>).variationOrderLine = { count: vi.fn().mockResolvedValue(0) };

    const res = await deleteZoneAction(fd({ id: "z1" }));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain("không thể xoá");
  });

  it("updateBoqLineAction tính lại effectiveQty/lineCost/lineTotal và tổng BOQ", async () => {
    (prismaMock as unknown as Record<string, unknown>).boqLine = {
      findUnique: vi.fn().mockResolvedValue({
        id: "bl1",
        boqVersionId: "bv1",
        qty: 10,
        wastagePct: 0,
        unitCost: 10000,
        unitSellPrice: 15000,
        boqVersion: { id: "bv1", projectId: "p1" },
      }),
    };
    (prismaMock as unknown as Record<string, unknown>).irrigationZone = {
      findUnique: vi.fn().mockResolvedValue({ id: "z1", projectId: "p1" }),
    };
    txMock.boqLine.update.mockResolvedValue({});

    const res = await updateBoqLineAction(
      fd({ id: "bl1", qty: "20", wastagePct: "5", unitSellPrice: "16000", zoneId: "z1" })
    );
    expect(res).toEqual({ ok: true });
    expect(txMock.boqLine.update).toHaveBeenCalledWith({
      where: { id: "bl1" },
      data: expect.objectContaining({
        qty: 20,
        wastagePct: 0.05,
        effectiveQty: 21,
        unitSellPrice: 16000,
        lineCost: 210000,
        lineTotal: 336000,
        zoneId: "z1",
      }),
    });
    expect(recalcMock).toHaveBeenCalledWith(txMock, "bv1");
  });

  it("deleteProjectTaskAction chặn xoá khi đã có nhật ký DSR", async () => {
    (prismaMock as unknown as Record<string, unknown>).projectTask = {
      findUnique: vi.fn().mockResolvedValue({ id: "t1", projectId: "p1", title: "Lắp ống" }),
      count: vi.fn().mockResolvedValue(0),
    };
    (prismaMock as unknown as Record<string, unknown>).dailyWorkLog = { count: vi.fn().mockResolvedValue(2) };
    const res = await deleteProjectTaskAction(fd({ id: "t1" }));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain("nhật ký công tác");
  });

  it("approveVariationOrderAction chỉ duyệt VO SUBMITTED và cộng HĐ + ngân sách vật tư", async () => {
    (prismaMock as unknown as Record<string, unknown>).variationOrder = {
      findUnique: vi.fn().mockResolvedValue({
        id: "vo1",
        voNo: "VO-2026-00001",
        status: "SUBMITTED",
        contractId: "c1",
        projectId: "p1",
        sellDelta: 5000000,
        costDelta: 2000000,
        daysExtension: 3,
        contract: { contractNo: "HD-01", projectId: "p1" },
      }),
    };
    txMock.variationOrder.updateMany.mockResolvedValue({ count: 1 });
    txMock.contract.update.mockResolvedValue({});
    txMock.projectBudget.findFirst.mockResolvedValue({ id: "bud1" });
    txMock.projectBudget.update.mockResolvedValue({});

    const res = await approveVariationOrderAction(fd({ id: "vo1" }));
    expect(res).toEqual({ ok: true });
    expect(txMock.contract.update).toHaveBeenCalledWith({
      where: { id: "c1" },
      data: { currentValue: { increment: 5000000 } },
    });
    expect(txMock.projectBudget.update).toHaveBeenCalledWith({
      where: { id: "bud1" },
      data: { voAdjustedAmount: { increment: 2000000 }, currentCapAmount: { increment: 2000000 } },
    });
    expect(writeAuditMock).toHaveBeenCalledWith(
      expect.objectContaining({ action: "VARIATION_ORDER_APPROVED", entityId: "vo1" }),
      txMock
    );
  });

  it("approveVariationOrderAction từ chối VO không ở trạng thái SUBMITTED", async () => {
    (prismaMock as unknown as Record<string, unknown>).variationOrder = {
      findUnique: vi.fn().mockResolvedValue({
        id: "vo1",
        status: "APPROVED",
        contract: { contractNo: "HD-01", projectId: "p1" },
      }),
    };
    const res = await approveVariationOrderAction(fd({ id: "vo1" }));
    expect(res.ok).toBe(false);
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it("deleteDailySiteReportAction hoàn tác tiến độ WBS, xoá chấm công/chi phí và DSR", async () => {
    (prismaMock as unknown as Record<string, unknown>).dailySiteReport = {
      findUnique: vi.fn().mockResolvedValue({
        id: "dsr1",
        reportNo: "DSR-2026-00001",
        projectId: "p1",
        project: { code: "HN-26-001" },
        reportDate: new Date("2026-12-10T00:00:00.000Z"),
        status: "APPROVED",
        workLogs: [{ taskId: "t1", qtyDoneToday: 5 }],
        timesheets: [{ id: "ts1", computedLaborCost: 500000, settlementId: null }],
      }),
    };
    (prismaMock as unknown as Record<string, unknown>).payrollLock = {
      findUnique: vi.fn().mockResolvedValue(null),
    };
    txMock.projectTask.findUnique.mockResolvedValue({ id: "t1", projectId: "p1", targetQty: 10, completedQty: 8 });

    const res = await deleteDailySiteReportAction(fd({ dsrId: "dsr1" }));

    expect(res).toEqual({ ok: true });
    expect(txMock.projectTask.update).toHaveBeenCalledWith({
      where: { id: "t1" },
      data: { completedQty: 3, progressPct: 30, status: "IN_PROGRESS" },
    });
    expect(txMock.projectExpense.deleteMany).toHaveBeenCalledWith({ where: { dsrId: "dsr1" } });
    expect(txMock.laborTimesheet.deleteMany).toHaveBeenCalledWith({ where: { dsrId: "dsr1" } });
    expect(txMock.dailySiteReport.delete).toHaveBeenCalledWith({ where: { id: "dsr1" } });
    expect(writeAuditMock).toHaveBeenCalledWith(
      expect.objectContaining({ action: "DAILY_SITE_REPORT_DELETED", entityId: "dsr1" }),
      txMock
    );
  });

  it("deleteDailySiteReportAction chặn khi kỳ lương đã khóa hoặc PM_SITE xoá DSR đã duyệt", async () => {
    (prismaMock as unknown as Record<string, unknown>).dailySiteReport = {
      findUnique: vi.fn().mockResolvedValue({
        id: "dsr1",
        reportNo: "DSR-2026-00001",
        projectId: "p1",
        project: { code: "HN-26-001" },
        reportDate: new Date("2026-12-10T00:00:00.000Z"),
        status: "SUBMITTED",
        workLogs: [],
        timesheets: [],
      }),
    };
    (prismaMock as unknown as Record<string, unknown>).payrollLock = {
      findUnique: vi.fn().mockResolvedValue({ period: "2026-12", lockedBy: "Giám đốc" }),
    };
    const locked = await deleteDailySiteReportAction(fd({ dsrId: "dsr1" }));
    expect(locked.ok).toBe(false);
    if (!locked.ok) expect(locked.error).toContain("đã bị khóa");
    expect(prismaMock.$transaction).not.toHaveBeenCalled();

    requireRoleMock.mockResolvedValue({ ...director, id: "u-pm", role: "PM_SITE" });
    (prismaMock as unknown as Record<string, unknown>).payrollLock = {
      findUnique: vi.fn().mockResolvedValue(null),
    };
    (prismaMock as unknown as Record<string, unknown>).dailySiteReport = {
      findUnique: vi.fn().mockResolvedValue({
        id: "dsr2",
        reportNo: "DSR-2026-00002",
        projectId: "p1",
        project: { code: "HN-26-001" },
        reportDate: new Date("2026-12-11T00:00:00.000Z"),
        status: "APPROVED",
        workLogs: [],
        timesheets: [],
      }),
    };
    const approved = await deleteDailySiteReportAction(fd({ dsrId: "dsr2" }));
    expect(approved.ok).toBe(false);
    if (!approved.ok) expect(approved.error).toContain("Chỉ Giám đốc");
  });

  it("rejectVariationOrderAction cập nhật REJECTED và ghi AuditLog", async () => {
    (prismaMock as unknown as Record<string, unknown>).variationOrder = {
      findUnique: vi.fn().mockResolvedValue({
        id: "vo1",
        voNo: "VO-2026-00001",
        status: "SUBMITTED",
        projectId: "p1",
        description: "Phát sinh thêm béc",
        sellDelta: 1000000,
        costDelta: 500000,
      }),
      update: vi.fn().mockResolvedValue({}),
    };
    const res = await rejectVariationOrderAction(fd({ id: "vo1" }));
    expect(res).toEqual({ ok: true });
    expect((prismaMock as unknown as { variationOrder: { update: ReturnType<typeof vi.fn> } }).variationOrder.update).toHaveBeenCalledWith({
      where: { id: "vo1" },
      data: { status: "REJECTED", approvedAt: null },
    });
    expect(writeAuditMock).toHaveBeenCalledWith(expect.objectContaining({ action: "VARIATION_ORDER_REJECTED" }));
  });
});
