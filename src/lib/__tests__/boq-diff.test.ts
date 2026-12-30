import { describe, expect, it } from "vitest";
import { diffBoqVersions, type BoqDiffLine } from "../boq-diff";

function line(itemId: string, sku: string, qty: number, unitSellPrice: number, unitCost: number): BoqDiffLine {
  return {
    itemId,
    sku,
    name: sku,
    qty,
    uom: "m",
    unitCost,
    unitSellPrice,
    lineCost: qty * unitCost,
    lineTotal: qty * unitSellPrice,
  };
}

describe("diffBoqVersions", () => {
  it("phát hiện thêm/xoá/thay đổi SKU và tính chênh lệch tiền bán / giá vốn", () => {
    const before = [
      line("i1", "PIPE-63", 100, 20_000, 12_000),
      line("i2", "VALVE-1", 5, 300_000, 180_000),
    ];
    const after = [
      line("i1", "PIPE-63", 120, 21_000, 12_000),
      line("i3", "PUMP-A", 1, 8_000_000, 5_000_000),
    ];
    const diff = diffBoqVersions(before, after);

    expect(diff.changedCount).toBe(3);
    const pipe = diff.rows.find((r) => r.sku === "PIPE-63");
    expect(pipe?.status).toBe("CHANGED");
    expect(pipe?.qtyDelta).toBe(20);
    expect(pipe?.sellDelta).toBe(120 * 21_000 - 100 * 20_000);

    expect(diff.rows.find((r) => r.sku === "VALVE-1")?.status).toBe("REMOVED");
    expect(diff.rows.find((r) => r.sku === "PUMP-A")?.status).toBe("ADDED");

    expect(diff.totalBeforeSell).toBe(100 * 20_000 + 5 * 300_000);
    expect(diff.totalAfterSell).toBe(120 * 21_000 + 8_000_000);
    expect(diff.sellDelta).toBe(diff.totalAfterSell - diff.totalBeforeSell);
    expect(diff.costDelta).toBe(diff.totalAfterCost - diff.totalBeforeCost);
  });

  it("gộp nhiều dòng cùng SKU ở các section khác nhau", () => {
    const before = [line("i1", "PIPE-63", 40, 20_000, 12_000), line("i1", "PIPE-63", 60, 20_000, 12_000)];
    const after = [line("i1", "PIPE-63", 110, 20_000, 12_000)];
    const diff = diffBoqVersions(before, after);
    expect(diff.rows).toHaveLength(1);
    expect(diff.rows[0].beforeQty).toBe(100);
    expect(diff.rows[0].afterQty).toBe(110);
    expect(diff.rows[0].status).toBe("CHANGED");
  });
});
