import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  prismaMock,
  txMock,
  requireRoleMock,
  writeAuditMock,
  revalidatePathMock,
} = vi.hoisted(() => {
  const txMock = {
    docSequence: { upsert: vi.fn() },
    boqVersion: { findFirst: vi.fn() },
    stockMovement: { findMany: vi.fn(), create: vi.fn() },
    stockMovementLine: { findMany: vi.fn() },
    stockBalance: { findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn(), create: vi.fn() },
    auditLog: { create: vi.fn() },
  };
  const prismaMock = {
    item: { findUnique: vi.fn(), findMany: vi.fn() },
    stockBalance: { findMany: vi.fn() },
    $transaction: vi.fn(),
  };
  return {
    prismaMock,
    txMock,
    requireRoleMock: vi.fn(),
    writeAuditMock: vi.fn(),
    revalidatePathMock: vi.fn(),
  };
});

vi.mock("next/cache", () => ({ revalidatePath: revalidatePathMock }));
vi.mock("@/lib/auth", () => ({
  requireRole: requireRoleMock,
  ACCESS_DENIED_MESSAGE: "Bạn không có quyền thực hiện thao tác này với vai trò hiện tại.",
}));
vi.mock("@/lib/audit", () => ({ writeAudit: writeAuditMock }));
vi.mock("@/lib/db", () => ({ prisma: prismaMock }));

import { createStockMovementAction } from "../actions";

const YEAR = new Date().getFullYear();

const warehouseUser = { id: "u-wh", name: "Thủ kho", email: "wh@erpirr.vn", role: "WAREHOUSE" };
const directorUser = { id: "u-dir", name: "Giám đốc", email: "dir@erpirr.vn", role: "DIRECTOR" };

const pipeItem = {
  id: "item-pipe",
  name: "Ống HDPE Ø25",
  sku: "PIPE-25",
  itemType: "PRODUCT",
  baseUom: "m",
  standardCost: 15_000,
  kitComponents: [],
};

const kitItem = {
  id: "item-kit",
  name: "Bộ đầu tưới Spray",
  sku: "KIT-SPRAY",
  itemType: "KIT",
  baseUom: "bộ",
  standardCost: 0,
  kitComponents: [
    {
      componentItemId: "comp-nozzle",
      quantityPerKit: 2,
      componentItem: {
        id: "comp-nozzle",
        name: "Béc phun",
        standardCost: 50_000,
      },
      uom: "cái",
    },
  ],
};

function formData(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [key, value] of Object.entries(fields)) fd.set(key, value);
  return fd;
}

function issueForm(overrides: Record<string, string> = {}) {
  return formData({
    movementType: "ISSUE_PROJECT",
    projectId: "proj-1",
    warehouseId: "wh-1",
    itemId: "item-pipe",
    inputQty: "2",
    inputUom: "Cuộn 200m",
    factorToBase: "200",
    ...overrides,
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  requireRoleMock.mockResolvedValue(warehouseUser);
  prismaMock.$transaction.mockImplementation(
    async (cb: (tx: typeof txMock) => Promise<unknown>) => cb(txMock)
  );
  txMock.docSequence.upsert.mockResolvedValue({ value: 5 });
  txMock.stockMovement.create.mockResolvedValue({ id: "mov-1" });
  txMock.boqVersion.findFirst.mockResolvedValue(null);
  txMock.stockMovement.findMany.mockResolvedValue([]);
  txMock.stockMovementLine.findMany.mockResolvedValue([]);
  txMock.stockBalance.updateMany.mockResolvedValue({ count: 1 });
  prismaMock.item.findMany.mockResolvedValue([]);
  prismaMock.stockBalance.findMany.mockResolvedValue([]);
});

describe("createStockMovementAction", () => {
  it("chặn người dùng không có vai trò DIRECTOR/WAREHOUSE", async () => {
    requireRoleMock.mockResolvedValue(null);

    const result = await createStockMovementAction(issueForm());

    expect(requireRoleMock).toHaveBeenCalledWith(["DIRECTOR", "WAREHOUSE"]);
    expect(result).toEqual({
      ok: false,
      error: "Bạn không có quyền thực hiện thao tác này với vai trò hiện tại.",
    });
    expect(prismaMock.item.findUnique).not.toHaveBeenCalled();
  });

  it("validate dữ liệu đầu vào trước khi chạm DB", async () => {
    const zeroQty = await createStockMovementAction(issueForm({ inputQty: "0" }));
    expect(zeroQty).toEqual({ ok: false, error: "Số lượng phải > 0" });

    const missingProject = await createStockMovementAction(
      issueForm({ movementType: "RETURN_PROJECT", projectId: "" })
    );
    expect(missingProject).toEqual({
      ok: false,
      error: "Vui lòng chọn dự án cho phiếu xuất/thu hồi",
    });

    const sameWarehouse = await createStockMovementAction(
      issueForm({ movementType: "TRANSFER", toWarehouseId: "wh-1" })
    );
    expect(sameWarehouse).toEqual({
      ok: false,
      error: "Kho nhận điều chuyển phải khác kho xuất",
    });

    expect(prismaMock.item.findUnique).not.toHaveBeenCalled();
  });

  it("xuất công trình: quy đổi Cuộn→Mét, trừ tồn kho nguồn, tạo phiếu XK và AuditLog", async () => {
    prismaMock.item.findUnique.mockResolvedValue(pipeItem);
    txMock.stockBalance.findFirst.mockResolvedValue({ id: "bal-1", onHandBaseQty: 1000 });

    const result = await createStockMovementAction(issueForm());

    expect(result).toEqual({ ok: true });
    expect(txMock.stockMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        docNo: `XK-${YEAR}-00005`,
        movementType: "ISSUE_PROJECT",
        fromWarehouseId: "wh-1",
        toWarehouseId: null,
        projectId: "proj-1",
        status: "POSTED",
        createdBy: warehouseUser.name,
        overBoqApprovedBy: null,
        lines: {
          create: [
            {
              itemId: "item-pipe",
              inputQty: 2,
              inputUom: "Cuộn 200m",
              baseQty: 400,
              unitCostAtPosting: 15_000,
              totalCost: 6_000_000,
              lotNo: null,
              serialListJson: null,
            },
          ],
        },
      }),
    });
    expect(txMock.stockBalance.updateMany).toHaveBeenCalledWith({
      where: { id: "bal-1", onHandBaseQty: { gte: 400 } },
      data: { onHandBaseQty: { decrement: 400 } },
    });
    expect(writeAuditMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "STOCK_ISSUE_PROJECT",
        entityType: "STOCK_MOVEMENT",
        entityId: "mov-1",
        projectId: "proj-1",
      }),
      txMock
    );
    expect(revalidatePathMock).toHaveBeenCalledWith("/warehouse");
    expect(revalidatePathMock).toHaveBeenCalledWith("/projects/proj-1");
  });

  it("chặn xuất kho khi tồn không đủ: không tạo phiếu, không trừ tồn", async () => {
    prismaMock.item.findUnique.mockResolvedValue(pipeItem);
    txMock.stockBalance.findFirst.mockResolvedValue({ id: "bal-1", onHandBaseQty: 100 });

    const result = await createStockMovementAction(issueForm());

    expect(result).toEqual({
      ok: false,
      error: "Tồn kho không đủ cho Ống HDPE Ø25: cần 400, hiện có 100",
    });
    expect(txMock.stockMovement.create).not.toHaveBeenCalled();
    expect(txMock.stockBalance.updateMany).not.toHaveBeenCalled();
    expect(txMock.stockBalance.update).not.toHaveBeenCalled();
    expect(writeAuditMock).not.toHaveBeenCalled();
  });

  it("chặn xuất kho lấn vào phần tồn đang giữ chỗ (reservedBaseQty)", async () => {
    prismaMock.item.findUnique.mockResolvedValue(pipeItem);
    txMock.stockBalance.findFirst.mockResolvedValue({
      id: "bal-1",
      onHandBaseQty: 500,
      reservedBaseQty: 200,
    });

    const result = await createStockMovementAction(issueForm());

    expect(result).toEqual({
      ok: false,
      error:
        "Tồn kho khả dụng không đủ cho Ống HDPE Ø25: cần 400, hiện có 500 (đang giữ chỗ 200, khả dụng 300)",
    });
    expect(txMock.stockBalance.updateMany).not.toHaveBeenCalled();
    expect(txMock.stockMovement.create).not.toHaveBeenCalled();
  });

  it("chặn vượt định mức BOQ với thủ kho; Giám đốc tích ghi đè mới được duyệt", async () => {
    prismaMock.item.findUnique.mockResolvedValue(pipeItem);
    txMock.stockBalance.findFirst.mockResolvedValue({ id: "bal-1", onHandBaseQty: 1000 });
    txMock.boqVersion.findFirst.mockResolvedValue({
      versionNo: 1,
      lines: [
        {
          itemId: "item-pipe",
          qty: 1,
          uom: "m",
          wastagePct: 0,
          item: {
            sku: "PIPE-25",
            name: "Ống HDPE Ø25",
            itemType: "PRODUCT",
            kitComponents: [],
          },
        },
      ],
    });

    const blocked = await createStockMovementAction(
      issueForm({ inputQty: "2", factorToBase: "1", inputUom: "m" })
    );
    expect(blocked).toEqual({
      ok: false,
      error:
        'Vượt định mức BOQ: Ống HDPE Ø25 (cần 2, còn định mức 1). Cần Giám đốc tích "Ghi đè vượt định mức" để duyệt ngoại lệ.',
    });
    expect(txMock.stockMovement.create).not.toHaveBeenCalled();

    requireRoleMock.mockResolvedValue(directorUser);
    const overrideWithoutTick = await createStockMovementAction(
      issueForm({ inputQty: "2", factorToBase: "1", inputUom: "m" })
    );
    expect(overrideWithoutTick.ok).toBe(false);

    const overridden = await createStockMovementAction(
      issueForm({ inputQty: "2", factorToBase: "1", inputUom: "m", allowOverBoq: "on" })
    );
    expect(overridden).toEqual({ ok: true });
    expect(txMock.stockMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        movementType: "ISSUE_PROJECT",
        overBoqApprovedBy: directorUser.name,
      }),
    });
  });

  it("nhập kho theo PO (GRN_PO) làm tăng tồn kho đích (tạo mới StockBalance nếu chưa có)", async () => {
    prismaMock.item.findUnique.mockResolvedValue(pipeItem);
    txMock.stockBalance.findFirst.mockResolvedValue(null);

    const result = await createStockMovementAction(
      formData({
        movementType: "GRN_PO",
        warehouseId: "wh-1",
        itemId: "item-pipe",
        inputQty: "10",
        inputUom: "m",
        factorToBase: "1",
      })
    );

    expect(result).toEqual({ ok: true });
    expect(txMock.stockMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        docNo: `NK-${YEAR}-00005`,
        movementType: "GRN_PO",
        fromWarehouseId: null,
        toWarehouseId: "wh-1",
      }),
    });
    expect(txMock.stockBalance.create).toHaveBeenCalledWith({
      data: { warehouseId: "wh-1", itemId: "item-pipe", onHandBaseQty: 10 },
    });
    expect(txMock.stockBalance.update).not.toHaveBeenCalled();
  });

  it("điều chuyển kho (TRANSFER) trừ kho nguồn và cộng kho đích", async () => {
    prismaMock.item.findUnique.mockResolvedValue(pipeItem);
    txMock.stockBalance.findFirst.mockImplementation(
      async ({ where }: { where: { warehouseId: string } }) =>
        where.warehouseId === "wh-1"
          ? { id: "bal-src", onHandBaseQty: 20 }
          : { id: "bal-dst", onHandBaseQty: 3 }
    );

    const result = await createStockMovementAction(
      formData({
        movementType: "TRANSFER",
        warehouseId: "wh-1",
        toWarehouseId: "wh-2",
        itemId: "item-pipe",
        inputQty: "5",
        inputUom: "m",
        factorToBase: "1",
      })
    );

    expect(result).toEqual({ ok: true });
    expect(txMock.stockMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        docNo: `DC-${YEAR}-00005`,
        movementType: "TRANSFER",
        fromWarehouseId: "wh-1",
        toWarehouseId: "wh-2",
      }),
    });
    expect(txMock.stockBalance.updateMany).toHaveBeenCalledWith({
      where: { id: "bal-src", onHandBaseQty: { gte: 5 } },
      data: { onHandBaseQty: { decrement: 5 } },
    });
    expect(txMock.stockBalance.update).toHaveBeenCalledWith({
      where: { id: "bal-dst" },
      data: { onHandBaseQty: { increment: 5 } },
    });
  });

  it("rã Kit BOM khi xuất kho: trừ tồn từng thành phần theo quantityPerKit", async () => {
    prismaMock.item.findUnique.mockResolvedValue(kitItem);
    txMock.stockBalance.findFirst.mockResolvedValue({ id: "bal-comp", onHandBaseQty: 10 });

    const result = await createStockMovementAction(
      formData({
        movementType: "ISSUE_PROJECT",
        projectId: "proj-1",
        warehouseId: "wh-1",
        itemId: "item-kit",
        inputQty: "3",
        inputUom: "bộ",
        factorToBase: "1",
      })
    );

    expect(result).toEqual({ ok: true });
    expect(txMock.stockMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        lines: {
          create: [
            {
              itemId: "comp-nozzle",
              inputQty: 6,
              inputUom: "cái",
              baseQty: 6,
              unitCostAtPosting: 50_000,
              totalCost: 300_000,
              lotNo: null,
              serialListJson: null,
            },
          ],
        },
      }),
    });
    expect(txMock.stockBalance.updateMany).toHaveBeenCalledWith({
      where: { id: "bal-comp", onHandBaseQty: { gte: 6 } },
      data: { onHandBaseQty: { decrement: 6 } },
    });
  });

  it("bắt buộc nhập đủ số Serial khi vật tư bật trackSerial", async () => {
    prismaMock.item.findUnique.mockResolvedValue({
      ...pipeItem,
      trackSerial: true,
    });
    const result = await createStockMovementAction(
      issueForm({
        inputQty: "2",
        inputUom: "cái",
        factorToBase: "1",
        serialList: "ONLY-ONE",
      })
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("cần nhập ít nhất 2 số serial");
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it("chặn chuyển trực tiếp dự án cũ → mới khi thiếu dự án nguồn", async () => {
    const result = await createStockMovementAction(
      issueForm({ movementType: "PROJECT_TO_PROJECT" })
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("dự án nguồn");
  });
});
