export interface KitComponentSpec {
  componentItemId: string;
  componentSku: string;
  componentName: string;
  quantityPerKit: number;
  baseUom: string;
}

export interface BoqTakeoffInputLine {
  itemId: string;
  sku: string;
  name: string;
  itemType: string;
  qty: number;
  uom: string;
  uomFactorToBase?: number;
  wastagePct: number;
  kitComponents?: KitComponentSpec[];
}

export interface ExplodedMaterialRequirement {
  itemId: string;
  sku: string;
  name: string;
  baseUom: string;
  requiredBaseQty: number;
}

/**
 * Quy đổi số lượng từ đơn vị nhập/xuất (Cuộn 200m, Cây 4m) sang đơn vị cơ sở (m, pcs).
 */
export function convertToBaseQty(qty: number, factorToBase = 1): number {
  if (qty < 0 || factorToBase <= 0) {
    throw new Error("Số lượng không được âm và hệ số quy đổi phải > 0");
  }
  return Math.round(qty * factorToBase * 1000) / 1000;
}

/**
 * Tách số mét/đơn vị cơ sở thành số nguyên cuộn/cây + phần lẻ hoàn trả hoặc cắt dở.
 */
export function splitBaseQtyToPacks(
  baseQty: number,
  factorToBase: number
): { fullPacks: number; remainderBaseQty: number } {
  if (baseQty < 0 || factorToBase <= 0) {
    throw new Error("Số lượng cơ sở không hợp lệ");
  }
  const fullPacks = Math.floor(baseQty / factorToBase);
  const remainderBaseQty = Math.round((baseQty - fullPacks * factorToBase) * 1000) / 1000;
  return { fullPacks, remainderBaseQty };
}

/**
 * Tính khối lượng BOQ có cộng % hao hụt cắt nối ống/phụ kiện.
 */
export function calculateEffectiveBoqQty(qty: number, wastagePct = 0): number {
  return Math.round(qty * (1 + wastagePct) * 1000) / 1000;
}

/**
 * Rã các dòng BOQ (bao gồm Kit/Assembly và Dual UOM) thành nhu cầu SKU phẳng theo đơn vị cơ sở.
 */
export function explodeBoqMaterialTakeoff(
  lines: BoqTakeoffInputLine[]
): ExplodedMaterialRequirement[] {
  const map = new Map<string, ExplodedMaterialRequirement>();

  const addRequirement = (
    itemId: string,
    sku: string,
    name: string,
    baseUom: string,
    qtyToAdd: number
  ) => {
    const existing = map.get(itemId);
    if (existing) {
      existing.requiredBaseQty =
        Math.round((existing.requiredBaseQty + qtyToAdd) * 1000) / 1000;
    } else {
      map.set(itemId, {
        itemId,
        sku,
        name,
        baseUom,
        requiredBaseQty: Math.round(qtyToAdd * 1000) / 1000,
      });
    }
  };

  for (const line of lines) {
    if (line.itemType === "LABOR" || line.itemType === "SERVICE") {
      continue;
    }

    const effectiveLineQty = calculateEffectiveBoqQty(line.qty, line.wastagePct);

    if (line.itemType === "KIT" && line.kitComponents?.length) {
      for (const comp of line.kitComponents) {
        addRequirement(
          comp.componentItemId,
          comp.componentSku,
          comp.componentName,
          comp.baseUom,
          effectiveLineQty * comp.quantityPerKit
        );
      }
    } else {
      const baseQty = convertToBaseQty(
        effectiveLineQty,
        line.uomFactorToBase ?? 1
      );
      addRequirement(line.itemId, line.sku, line.name, line.uom, baseQty);
    }
  }

  return Array.from(map.values());
}

export interface LaborCostInput {
  workerType: "INTERNAL_TECH" | "DAILY_CASUAL" | string;
  monthlyBaseSalary: number;
  dailyWageRate: number;
  workUnits: number;
  overtimeHours: number;
  siteAllowanceAmount: number;
  standardDaysPerMonth?: number;
  overtimeMultiplier?: number;
}

/**
 * Tính chi phí nhân công trong ngày cho thợ nội bộ (phân bổ lương tháng) hoặc thợ công nhật.
 */
export function calculateLaborDayCost(input: LaborCostInput): number {
  const standardDays = input.standardDaysPerMonth ?? 26;
  const otMultiplier = input.overtimeMultiplier ?? 1.5;

  const baseDailyRate =
    input.workerType === "INTERNAL_TECH"
      ? input.monthlyBaseSalary / standardDays
      : input.dailyWageRate;

  const hourlyRate = baseDailyRate / 8;
  const regularPay = baseDailyRate * input.workUnits;
  const overtimePay = hourlyRate * otMultiplier * input.overtimeHours;

  return Math.round(regularPay + overtimePay + input.siteAllowanceAmount);
}
