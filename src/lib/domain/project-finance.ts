export type CostCategory =
  | "MATERIAL"
  | "INTERNAL_LABOR"
  | "CASUAL_LABOR"
  | "SUBCONTRACT"
  | "EQUIPMENT_RENTAL"
  | "SITE_OVERHEAD";

export interface BudgetLineInput {
  costCategory: CostCategory | string;
  baselineAmount: number;
  voAdjustedAmount: number;
  currentCapAmount: number;
}

export interface ProjectFinancialInput {
  originalContractValue: number;
  approvedVoSellDelta: number;
  issuedMaterialCost: number;
  returnedMaterialCost: number;
  internalLaborCost: number;
  casualLaborCost: number;
  subcontractCertifiedCost: number;
  equipmentRentalExpense: number;
  siteOverheadExpense: number;
  cashInTotal: number;
  cashOutTotal: number;
  budgets: BudgetLineInput[];
}

export interface BudgetCategoryVariance {
  costCategory: string;
  budgetCap: number;
  actualCost: number;
  utilizationPct: number;
  remainingAmount: number;
  alertStatus: "OK" | "WARNING" | "OVER_BUDGET";
}

export interface ProjectFinancialSummary {
  contractRevenue: number;
  materialNetCost: number;
  totalLaborAndSubcontractCost: number;
  totalSiteExpenseCost: number;
  totalActualCost: number;
  grossProfit: number;
  grossMarginPct: number;
  cashInTotal: number;
  cashOutTotal: number;
  netCashflow: number;
  budgetVariances: BudgetCategoryVariance[];
}

/**
 * Tính toán đồng thời P&L thực tế, đối soát trần ngân sách BOQ và Dòng tiền dự án.
 */
export function computeProjectFinancialSummary(
  input: ProjectFinancialInput
): ProjectFinancialSummary {
  const contractRevenue =
    input.originalContractValue + input.approvedVoSellDelta;
  const materialNetCost = Math.max(
    0,
    input.issuedMaterialCost - input.returnedMaterialCost
  );
  const totalLaborAndSubcontractCost =
    input.internalLaborCost +
    input.casualLaborCost +
    input.subcontractCertifiedCost;
  const totalSiteExpenseCost =
    input.equipmentRentalExpense + input.siteOverheadExpense;

  const totalActualCost =
    materialNetCost + totalLaborAndSubcontractCost + totalSiteExpenseCost;
  const grossProfit = contractRevenue - totalActualCost;
  const grossMarginPct =
    contractRevenue > 0
      ? Math.round((grossProfit / contractRevenue) * 1000) / 10
      : 0;

  const actualByCategory: Record<string, number> = {
    MATERIAL: materialNetCost,
    INTERNAL_LABOR: input.internalLaborCost,
    CASUAL_LABOR: input.casualLaborCost,
    SUBCONTRACT: input.subcontractCertifiedCost,
    EQUIPMENT_RENTAL: input.equipmentRentalExpense,
    SITE_OVERHEAD: input.siteOverheadExpense,
  };

  const budgetVariances: BudgetCategoryVariance[] = input.budgets.map((b) => {
    const actualCost = actualByCategory[b.costCategory] ?? 0;
    const budgetCap = b.currentCapAmount;
    const utilizationPct =
      budgetCap > 0 ? Math.round((actualCost / budgetCap) * 1000) / 10 : 0;
    const alertStatus: BudgetCategoryVariance["alertStatus"] =
      utilizationPct > 100
        ? "OVER_BUDGET"
        : utilizationPct >= 90
          ? "WARNING"
          : "OK";

    return {
      costCategory: b.costCategory,
      budgetCap,
      actualCost,
      utilizationPct,
      remainingAmount: budgetCap - actualCost,
      alertStatus,
    };
  });

  return {
    contractRevenue,
    materialNetCost,
    totalLaborAndSubcontractCost,
    totalSiteExpenseCost,
    totalActualCost,
    grossProfit,
    grossMarginPct,
    cashInTotal: input.cashInTotal,
    cashOutTotal: input.cashOutTotal,
    netCashflow: input.cashInTotal - input.cashOutTotal,
    budgetVariances,
  };
}
