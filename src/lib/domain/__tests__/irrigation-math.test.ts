import { describe, expect, it } from "vitest";
import {
  calculateEffectiveBoqQty,
  calculateLaborDayCost,
  convertToBaseQty,
  explodeBoqMaterialTakeoff,
  splitBaseQtyToPacks,
} from "../irrigation-math";

describe("irrigation-math domain helpers", () => {
  it("converts roll/pipe quantities to base meters and splits leftover rolls", () => {
    expect(convertToBaseQty(3, 200)).toBe(600);
    expect(splitBaseQtyToPacks(365, 200)).toEqual({
      fullPacks: 1,
      remainderBaseQty: 165,
    });
  });

  it("explodes Kit BOQ lines with wastage into flat base SKU requirements", () => {
    const result = explodeBoqMaterialTakeoff([
      {
        itemId: "kit-spray",
        sku: "KIT-SPRAY-01",
        name: "Bộ đầu tưới Spray 1804 hoàn chỉnh",
        itemType: "KIT",
        qty: 20,
        uom: "bộ",
        wastagePct: 0,
        kitComponents: [
          {
            componentItemId: "body-1804",
            componentSku: "RB-1804",
            componentName: "Thân tưới Rain Bird 1804",
            quantityPerKit: 1,
            baseUom: "cái",
          },
          {
            componentItemId: "nozzle-van",
            componentSku: "RB-10VAN",
            componentName: "Béc phun chỉnh góc 10VAN",
            quantityPerKit: 1,
            baseUom: "cái",
          },
          {
            componentItemId: "saddle-25",
            componentSku: "FT-SD25",
            componentName: "Đai khởi thủy ren 25x1/2",
            quantityPerKit: 1,
            baseUom: "cái",
          },
        ],
      },
      {
        itemId: "pipe-hdpe-25",
        sku: "PIPE-HDPE-25",
        name: "Ống HDPE Ø25 PN10",
        itemType: "PRODUCT",
        qty: 2,
        uom: "Cuộn 200m",
        uomFactorToBase: 200,
        wastagePct: 0.05,
      },
    ]);

    expect(calculateEffectiveBoqQty(2, 0.05)).toBe(2.1);
    expect(result).toHaveLength(4);
    expect(result.find((r) => r.sku === "RB-1804")?.requiredBaseQty).toBe(20);
    expect(result.find((r) => r.sku === "PIPE-HDPE-25")?.requiredBaseQty).toBe(
      420
    );
  });

  it("calculates internal and casual labor daily costs accurately", () => {
    const internalCost = calculateLaborDayCost({
      workerType: "INTERNAL_TECH",
      monthlyBaseSalary: 13_000_000,
      dailyWageRate: 0,
      workUnits: 1,
      overtimeHours: 2,
      siteAllowanceAmount: 150_000,
    });
    // 13,000,000 / 26 = 500,000/day; hourly = 62,500; 2h OT @ 1.5x = 187,500; + 150,000 = 837,500
    expect(internalCost).toBe(837_500);

    const casualCost = calculateLaborDayCost({
      workerType: "DAILY_CASUAL",
      monthlyBaseSalary: 0,
      dailyWageRate: 400_000,
      workUnits: 0.5,
      overtimeHours: 0,
      siteAllowanceAmount: 50_000,
    });
    expect(casualCost).toBe(250_000);
  });
});
