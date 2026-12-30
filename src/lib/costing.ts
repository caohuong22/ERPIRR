import type { Prisma } from "@prisma/client";

type CostDb = Pick<Prisma.TransactionClient, "stockMovementLine">;

/**
 * Giá vốn bình quân gia quyền theo các phiếu nhập kho mua hàng (GRN_PO) đã ghi sổ.
 * Trả về Map itemId -> đơn giá bình quân; item chưa từng nhập mua sẽ không có trong Map
 * (khi đó dùng giá vốn chuẩn item.standardCost làm fallback).
 */
export async function getAveragePurchaseCosts(
  db: CostDb,
  itemIds: string[]
): Promise<Map<string, number>> {
  const ids = Array.from(new Set(itemIds)).filter(Boolean);
  if (ids.length === 0) return new Map();

  const lines = await db.stockMovementLine.findMany({
    where: {
      itemId: { in: ids },
      movement: { movementType: "GRN_PO", status: "POSTED" },
    },
    select: { itemId: true, baseQty: true, totalCost: true },
  });

  const acc = new Map<string, { qty: number; cost: number }>();
  for (const line of lines) {
    const entry = acc.get(line.itemId) ?? { qty: 0, cost: 0 };
    entry.qty += line.baseQty;
    entry.cost += line.totalCost;
    acc.set(line.itemId, entry);
  }

  const result = new Map<string, number>();
  for (const [itemId, entry] of acc) {
    if (entry.qty > 0) result.set(itemId, entry.cost / entry.qty);
  }
  return result;
}
