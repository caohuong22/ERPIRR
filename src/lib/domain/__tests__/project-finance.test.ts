import { describe, expect, it } from "vitest";
import { computeProjectFinancialSummary } from "../project-finance";

describe("project-finance P&L and cashflow", () => {
  it("computes P&L, net material cost after returns, cashflow, and budget alerts", () => {
    const summary = computeProjectFinancialSummary({
      originalContractValue: 450_000_000,
      approvedVoSellDelta: 35_000_000,
      issuedMaterialCost: 220_000_000,
      returnedMaterialCost: 18_000_000,
      internalLaborCost: 38_000_000,
      casualLaborCost: 14_000_000,
      subcontractCertifiedCost: 28_000_000,
      equipmentRentalExpense: 12_000_000,
      siteOverheadExpense: 9_000_000,
      cashInTotal: 340_000_000,
      cashOutTotal: 295_000_000,
      budgets: [
        {
          costCategory: "MATERIAL",
          baselineAmount: 210_000_000,
          voAdjustedAmount: 15_000_000,
          currentCapAmount: 225_000_000,
        },
        {
          costCategory: "CASUAL_LABOR",
          baselineAmount: 12_000_000,
          voAdjustedAmount: 0,
          currentCapAmount: 12_000_000,
        },
      ],
    });

    expect(summary.contractRevenue).toBe(485_000_000);
    expect(summary.materialNetCost).toBe(202_000_000);
    expect(summary.totalLaborAndSubcontractCost).toBe(80_000_000);
    expect(summary.totalSiteExpenseCost).toBe(21_000_000);
    expect(summary.totalActualCost).toBe(303_000_000);
    expect(summary.grossProfit).toBe(182_000_000);
    expect(summary.netCashflow).toBe(45_000_000);

    const matBudget = summary.budgetVariances.find(
      (b) => b.costCategory === "MATERIAL"
    );
    expect(matBudget?.alertStatus).toBe("OK");

    const casualBudget = summary.budgetVariances.find(
      (b) => b.costCategory === "CASUAL_LABOR"
    );
    expect(casualBudget?.alertStatus).toBe("OVER_BUDGET");
  });
});
