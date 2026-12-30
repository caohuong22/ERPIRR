export interface BoqDiffLine {
  itemId: string;
  sku: string;
  name: string;
  qty: number;
  uom: string;
  unitCost: number;
  unitSellPrice: number;
  lineCost: number;
  lineTotal: number;
}

export interface BoqDiffRow {
  key: string;
  sku: string;
  name: string;
  uom: string;
  status: "ADDED" | "REMOVED" | "CHANGED" | "SAME";
  beforeQty: number;
  afterQty: number;
  qtyDelta: number;
  beforeUnitSell: number;
  afterUnitSell: number;
  beforeTotalSell: number;
  afterTotalSell: number;
  sellDelta: number;
  beforeTotalCost: number;
  afterTotalCost: number;
  costDelta: number;
}

export interface BoqDiffResult {
  rows: BoqDiffRow[];
  totalBeforeSell: number;
  totalAfterSell: number;
  sellDelta: number;
  totalBeforeCost: number;
  totalAfterCost: number;
  costDelta: number;
  changedCount: number;
}

/**
 * So sánh 2 phiên bản BOQ theo SKU (gộp các dòng trùng itemId qua các section),
 * trả về chênh lệch khối lượng, giá bán và giá vốn.
 */
export function diffBoqVersions(
  beforeLines: BoqDiffLine[],
  afterLines: BoqDiffLine[]
): BoqDiffResult {
  type Acc = {
    sku: string;
    name: string;
    uom: string;
    qty: number;
    totalSell: number;
    totalCost: number;
    unitSell: number;
  };
  const summarize = (lines: BoqDiffLine[]) => {
    const map = new Map<string, Acc>();
    for (const l of lines) {
      const acc = map.get(l.itemId) ?? {
        sku: l.sku,
        name: l.name,
        uom: l.uom,
        qty: 0,
        totalSell: 0,
        totalCost: 0,
        unitSell: l.unitSellPrice,
      };
      acc.qty += l.qty;
      acc.totalSell += l.lineTotal;
      acc.totalCost += l.lineCost;
      map.set(l.itemId, acc);
    }
    return map;
  };

  const beforeMap = summarize(beforeLines);
  const afterMap = summarize(afterLines);
  const keys = Array.from(new Set([...beforeMap.keys(), ...afterMap.keys()]));
  const order: Record<BoqDiffRow["status"], number> = {
    ADDED: 0,
    CHANGED: 1,
    REMOVED: 2,
    SAME: 3,
  };

  const rows: BoqDiffRow[] = keys.map((key) => {
    const b = beforeMap.get(key);
    const a = afterMap.get(key);
    const beforeQty = b?.qty ?? 0;
    const afterQty = a?.qty ?? 0;
    const beforeTotalSell = b?.totalSell ?? 0;
    const afterTotalSell = a?.totalSell ?? 0;
    const beforeTotalCost = b?.totalCost ?? 0;
    const afterTotalCost = a?.totalCost ?? 0;
    const qtyDelta = Math.round((afterQty - beforeQty) * 1000) / 1000;
    const sellDelta = Math.round(afterTotalSell - beforeTotalSell);
    const costDelta = Math.round(afterTotalCost - beforeTotalCost);
    const changed =
      Math.abs(qtyDelta) > 0.0001 ||
      Math.abs(sellDelta) > 0.5 ||
      Math.abs(costDelta) > 0.5 ||
      Math.abs((a?.unitSell ?? 0) - (b?.unitSell ?? 0)) > 0.5;
    return {
      key,
      sku: a?.sku ?? b?.sku ?? key,
      name: a?.name ?? b?.name ?? "",
      uom: a?.uom ?? b?.uom ?? "",
      status: !b ? "ADDED" : !a ? "REMOVED" : changed ? "CHANGED" : "SAME",
      beforeQty,
      afterQty,
      qtyDelta,
      beforeUnitSell: b?.unitSell ?? 0,
      afterUnitSell: a?.unitSell ?? 0,
      beforeTotalSell,
      afterTotalSell,
      sellDelta,
      beforeTotalCost,
      afterTotalCost,
      costDelta,
    };
  });
  rows.sort((x, y) => order[x.status] - order[y.status] || x.sku.localeCompare(y.sku));

  const totalBeforeSell = Math.round(beforeLines.reduce((s, l) => s + l.lineTotal, 0));
  const totalAfterSell = Math.round(afterLines.reduce((s, l) => s + l.lineTotal, 0));
  const totalBeforeCost = Math.round(beforeLines.reduce((s, l) => s + l.lineCost, 0));
  const totalAfterCost = Math.round(afterLines.reduce((s, l) => s + l.lineCost, 0));

  return {
    rows,
    totalBeforeSell,
    totalAfterSell,
    sellDelta: totalAfterSell - totalBeforeSell,
    totalBeforeCost,
    totalAfterCost,
    costDelta: totalAfterCost - totalBeforeCost,
    changedCount: rows.filter((r) => r.status !== "SAME").length,
  };
}
