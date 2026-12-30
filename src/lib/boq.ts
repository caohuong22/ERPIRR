import type { Prisma } from "@prisma/client";
import { explodeBoqMaterialTakeoff } from "@/lib/domain/irrigation-math";

export async function recalculateBoqVersionTotals(
  tx: Pick<Prisma.TransactionClient, "boqVersion">,
  boqVersionId: string
) {
  const version = await tx.boqVersion.findUnique({
    where: { id: boqVersionId },
    include: { lines: true },
  });
  if (!version) return;

  const totalCost = version.lines.reduce((s, l) => s + l.lineCost, 0);
  const totalSellBeforeTax = version.lines.reduce((s, l) => s + l.lineTotal, 0);
  const vatAmount = Math.round(totalSellBeforeTax * version.vatRate);
  const totalSellAfterTax = totalSellBeforeTax + vatAmount;
  const marginPercent =
    totalSellBeforeTax > 0
      ? Math.round(((totalSellBeforeTax - totalCost) / totalSellBeforeTax) * 1000) / 10
      : 0;

  await tx.boqVersion.update({
    where: { id: boqVersionId },
    data: {
      totalCost,
      totalSellBeforeTax,
      vatAmount,
      totalSellAfterTax,
      marginPercent,
    },
  });
}

export interface BoqAllowanceRow {
  projectId: string;
  itemId: string;
  sku: string;
  name: string;
  baseUom: string;
  allowedBaseQty: number;
  issuedBaseQty: number;
  returnedBaseQty: number;
  remainingBaseQty: number;
}

export interface ProjectBoqAllowance {
  hasBoq: boolean;
  boqVersionNo: number | null;
  rows: BoqAllowanceRow[];
}

type AllowanceDb = Pick<Prisma.TransactionClient, "boqVersion" | "stockMovement">;

function round3(n: number) {
  return Math.round(n * 1000) / 1000;
}

export async function computeProjectBoqAllowance(
  db: AllowanceDb,
  projectId: string
): Promise<ProjectBoqAllowance> {
  // Chỉ phiên bản BOQ đã được Giám đốc duyệt mới có hiệu lực kiểm soát định mức xuất kho
  const boq = await db.boqVersion.findFirst({
    where: { projectId, status: "APPROVED" },
    orderBy: { versionNo: "desc" },
    include: {
      lines: {
        include: {
          item: {
            include: {
              kitComponents: { include: { componentItem: true } },
            },
          },
        },
      },
    },
  });

  if (!boq) {
    return { hasBoq: false, boqVersionNo: null, rows: [] };
  }

  const exploded = explodeBoqMaterialTakeoff(
    boq.lines.map((line) => ({
      itemId: line.itemId,
      sku: line.item.sku,
      name: line.item.name,
      itemType: line.item.itemType,
      qty: line.qty,
      uom: line.uom,
      wastagePct: line.wastagePct,
      kitComponents: line.item.kitComponents.map((kc) => ({
        componentItemId: kc.componentItemId,
        componentSku: kc.componentItem.sku,
        componentName: kc.componentItem.name,
        quantityPerKit: kc.quantityPerKit,
        baseUom: kc.componentItem.baseUom,
      })),
    }))
  );

  const issuedByItem = new Map<string, number>();
  const returnedByItem = new Map<string, number>();
  const extraMeta = new Map<string, { sku: string; name: string; baseUom: string }>();

  const movements = await db.stockMovement.findMany({
    where: {
      projectId,
      status: "POSTED",
      movementType: { in: ["ISSUE_PROJECT", "RETURN_PROJECT"] },
    },
    include: { lines: { include: { item: true } } },
  });

  for (const m of movements) {
    for (const l of m.lines) {
      if (m.movementType === "ISSUE_PROJECT") {
        issuedByItem.set(l.itemId, (issuedByItem.get(l.itemId) ?? 0) + l.baseQty);
      } else if (m.movementType === "RETURN_PROJECT") {
        returnedByItem.set(l.itemId, (returnedByItem.get(l.itemId) ?? 0) + l.baseQty);
      }
      if (!extraMeta.has(l.itemId)) {
        extraMeta.set(l.itemId, {
          sku: l.item.sku,
          name: l.item.name,
          baseUom: l.item.baseUom,
        });
      }
    }
  }

  const explodedById = new Map(exploded.map((e) => [e.itemId, e]));
  const rows: BoqAllowanceRow[] = [];
  const seen = new Set<string>();

  for (const e of exploded) {
    const allowed = e.requiredBaseQty;
    const issued = issuedByItem.get(e.itemId) ?? 0;
    const returned = returnedByItem.get(e.itemId) ?? 0;
    seen.add(e.itemId);
    rows.push({
      projectId,
      itemId: e.itemId,
      sku: e.sku,
      name: e.name,
      baseUom: e.baseUom,
      allowedBaseQty: round3(allowed),
      issuedBaseQty: round3(issued),
      returnedBaseQty: round3(returned),
      remainingBaseQty: round3(allowed - issued + returned),
    });
  }

  for (const [itemId, issued] of issuedByItem) {
    if (seen.has(itemId)) continue;
    const meta = extraMeta.get(itemId);
    if (!meta) continue;
    const returned = returnedByItem.get(itemId) ?? 0;
    rows.push({
      projectId,
      itemId,
      sku: meta.sku,
      name: meta.name,
      baseUom: meta.baseUom,
      allowedBaseQty: 0,
      issuedBaseQty: round3(issued),
      returnedBaseQty: round3(returned),
      remainingBaseQty: round3(-issued + returned),
    });
  }

  return { hasBoq: true, boqVersionNo: boq.versionNo, rows };
}
