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
  /** Chi phí đã cam kết nhưng chưa phát sinh thực tế (PO chưa nhận đủ, giá trị giao khoán còn lại) */
  committedByCategory?: Record<string, number>;
  /** Bảo hiểm DN phân bổ cho nhân công nội bộ của dự án (ngoài lương chấm công) */
  employerInsuranceCost?: number;
}

export interface BudgetCategoryVariance {
  costCategory: string;
  budgetCap: number;
  actualCost: number;
  committedCost: number;
  /** Còn khả dụng sau khi trừ cả thực tế và cam kết */
  availableAfterCommit: number;
  /** % sử dụng trên cơ sở thực tế + cam kết */
  utilizationPct: number;
  /** Còn lại trên cơ sở thực tế (giữ tương thích) */
  remainingAmount: number;
  alertStatus: "OK" | "WARNING" | "OVER_BUDGET";
}

export interface ProjectFinancialSummary {
  contractRevenue: number;
  materialNetCost: number;
  employerInsuranceCost: number;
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
  const employerInsuranceCost = Math.max(0, input.employerInsuranceCost ?? 0);
  const internalLaborCost = input.internalLaborCost + employerInsuranceCost;
  const totalLaborAndSubcontractCost =
    internalLaborCost +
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
    INTERNAL_LABOR: internalLaborCost,
    CASUAL_LABOR: input.casualLaborCost,
    SUBCONTRACT: input.subcontractCertifiedCost,
    EQUIPMENT_RENTAL: input.equipmentRentalExpense,
    SITE_OVERHEAD: input.siteOverheadExpense,
  };

  const committedByCategory = input.committedByCategory ?? {};
  const budgetVariances: BudgetCategoryVariance[] = input.budgets.map((b) => {
    const actualCost = actualByCategory[b.costCategory] ?? 0;
    const committedCost = Math.max(0, committedByCategory[b.costCategory] ?? 0);
    const budgetCap = b.currentCapAmount;
    const exposure = actualCost + committedCost;
    const utilizationPct =
      budgetCap > 0 ? Math.round((exposure / budgetCap) * 1000) / 10 : 0;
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
      committedCost,
      availableAfterCommit: budgetCap - exposure,
      utilizationPct,
      remainingAmount: budgetCap - actualCost,
      alertStatus,
    };
  });

  return {
    contractRevenue,
    materialNetCost,
    employerInsuranceCost,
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
