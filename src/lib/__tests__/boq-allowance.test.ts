import type { Prisma } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { computeProjectBoqAllowance } from "../boq";

type AllowanceDb = Pick<Prisma.TransactionClient, "boqVersion" | "stockMovement">;

function makeDb(boq: unknown, movements: unknown[] = []) {
  return {
    boqVersion: { findFirst: vi.fn().mockResolvedValue(boq) },
    stockMovement: { findMany: vi.fn().mockResolvedValue(movements) },
  } as unknown as AllowanceDb;
}

const boqV2 = {
  versionNo: 2,
  lines: [
    {
      itemId: "pipe-25",
      qty: 2,
      uom: "m",
      wastagePct: 0.05,
      item: { sku: "PIPE-25", name: "Ống HDPE Ø25", itemType: "PRODUCT", kitComponents: [] },
    },
    {
      itemId: "kit-spray",
      qty: 10,
      uom: "bộ",
      wastagePct: 0,
      item: {
        sku: "KIT-SPRAY",
        name: "Bộ đầu tưới Spray",
        itemType: "KIT",
        kitComponents: [
          {
            componentItemId: "body-1804",
            quantityPerKit: 1,
            componentItem: { sku: "RB-1804", name: "Thân tưới", baseUom: "cái" },
          },
          {
            componentItemId: "nozzle-10",
            quantityPerKit: 2,
            componentItem: { sku: "RB-10", name: "Béc phun", baseUom: "cái" },
          },
        ],
      },
    },
  ],
};

const movements = [
  {
    movementType: "ISSUE_PROJECT",
    lines: [
      { itemId: "pipe-25", baseQty: 2.1, item: { sku: "PIPE-25", name: "Ống HDPE Ø25", baseUom: "m" } },
      { itemId: "nozzle-10", baseQty: 18, item: { sku: "RB-10", name: "Béc phun", baseUom: "cái" } },
      { itemId: "extra-glue", baseQty: 3, item: { sku: "GLUE", name: "Keo dán", baseUom: "lọ" } },
    ],
  },
  {
    movementType: "RETURN_PROJECT",
    lines: [
      { itemId: "pipe-25", baseQty: 0.1, item: { sku: "PIPE-25", name: "Ống HDPE Ø25", baseUom: "m" } },
      { itemId: "extra-glue", baseQty: 1, item: { sku: "GLUE", name: "Keo dán", baseUom: "lọ" } },
    ],
  },
];

describe("computeProjectBoqAllowance", () => {
  it("trả hasBoq=false khi dự án chưa có BOQ", async () => {
    const db = makeDb(null);
    await expect(computeProjectBoqAllowance(db, "p1")).resolves.toEqual({
      hasBoq: false,
      boqVersionNo: null,
      rows: [],
    });
    expect(db.stockMovement.findMany).not.toHaveBeenCalled();
  });

  it("rã Kit BOM + hao hụt, tính còn lại = định mức - đã xuất + đã hoàn trả, và ghi nhận vật tư phát sinh", async () => {
    const db = makeDb(boqV2, movements);
    const result = await computeProjectBoqAllowance(db, "p1");

    expect(result.hasBoq).toBe(true);
    expect(result.boqVersionNo).toBe(2);
    expect(result.rows).toHaveLength(4);

    const byItem = new Map(result.rows.map((row) => [row.itemId, row]));

    expect(byItem.get("pipe-25")).toEqual({
      projectId: "p1",
      itemId: "pipe-25",
      sku: "PIPE-25",
      name: "Ống HDPE Ø25",
      baseUom: "m",
      allowedBaseQty: 2.1,
      issuedBaseQty: 2.1,
      returnedBaseQty: 0.1,
      remainingBaseQty: 0.1,
    });

    expect(byItem.get("body-1804")).toMatchObject({
      allowedBaseQty: 10,
      issuedBaseQty: 0,
      returnedBaseQty: 0,
      remainingBaseQty: 10,
    });

    expect(byItem.get("nozzle-10")).toMatchObject({
      allowedBaseQty: 20,
      issuedBaseQty: 18,
      returnedBaseQty: 0,
      remainingBaseQty: 2,
    });

    // Vật tư xuất công trình nhưng không có trong BOQ: định mức 0, còn lại âm → sẽ bị chặn khi xuất tiếp
    expect(byItem.get("extra-glue")).toMatchObject({
      sku: "GLUE",
      allowedBaseQty: 0,
      issuedBaseQty: 3,
      returnedBaseQty: 1,
      remainingBaseQty: -2,
    });
  });

  it("truy vấn đúng BOQ mới nhất và chỉ lấy phiếu xuất/thu hồi đã POSTED", async () => {
    const db = makeDb(boqV2, []);
    await computeProjectBoqAllowance(db, "p1");

    expect(db.boqVersion.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { projectId: "p1", status: "APPROVED" },
        orderBy: { versionNo: "desc" },
      })
    );
    expect(db.stockMovement.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          projectId: "p1",
          status: "POSTED",
          movementType: { in: ["ISSUE_PROJECT", "RETURN_PROJECT"] },
        },
      })
    );
  });
});
