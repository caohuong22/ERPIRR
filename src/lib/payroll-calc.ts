/**
 * Tính lương, bảo hiểm & thuế TNCN (phương pháp tháng, biểu lũy tiến rút gọn).
 * Các mức tham chiếu có thể điều chỉnh tại đây khi Nhà nước thay đổi chính sách.
 */
export const PAYROLL_RATES = {
  /** Lương cơ sở làm trần đóng BHXH (VNĐ/tháng) */
  baseSalaryForInsuranceCap: 2_340_000,
  /** Trần đóng BHXH/BHYT/BHTN = 20 lần lương cơ sở */
  insuranceCapMultiplier: 20,
  /** Tỷ lệ NLĐ đóng: BHXH 8% + BHYT 1.5% + BHTN 1% */
  employeeInsuranceRate: 0.105,
  /** Tỷ lệ DN đóng: BHXH 17.5% + BHYT 3% + BHTN 1% */
  employerInsuranceRate: 0.215,
  personalDeduction: 11_000_000,
  dependentDeduction: 4_400_000,
} as const;

export interface PayrollCalcInput {
  /** Tổng thu nhập tính theo công/chấm công trong tháng (gồm phụ cấp) */
  gross: number;
  /** Mức lương làm căn cứ đóng bảo hiểm (0 = không đóng BHXH) */
  insuranceSalary: number;
  dependentCount: number;
  /** Số ngày nghỉ (chỉ để lưu vết) */
  leaveDays?: number;
}

export interface PayrollCalcResult {
  gross: number;
  insuranceBase: number;
  insuranceEmployee: number;
  insuranceEmployer: number;
  personalDeduction: number;
  dependentDeduction: number;
  taxableIncome: number;
  personalIncomeTax: number;
  netPay: number;
}

/** Biểu thuế TNCN lũy tiến từng phần theo tháng (đơn vị VNĐ). */
export function calculatePersonalIncomeTax(taxableMonthlyIncome: number): number {
  if (taxableMonthlyIncome <= 0) return 0;
  const brackets: Array<{ limit: number; rate: number }> = [
    { limit: 5_000_000, rate: 0.05 },
    { limit: 10_000_000, rate: 0.1 },
    { limit: 18_000_000, rate: 0.15 },
    { limit: 32_000_000, rate: 0.2 },
    { limit: 52_000_000, rate: 0.25 },
    { limit: 80_000_000, rate: 0.3 },
    { limit: Number.POSITIVE_INFINITY, rate: 0.35 },
  ];
  let remaining = taxableMonthlyIncome;
  let previousLimit = 0;
  let tax = 0;
  for (const bracket of brackets) {
    if (remaining <= 0) break;
    const span = bracket.limit - previousLimit;
    const portion = Math.min(remaining, span);
    tax += portion * bracket.rate;
    remaining -= portion;
    previousLimit = bracket.limit;
  }
  return Math.round(tax);
}

export function computePayroll(input: PayrollCalcInput): PayrollCalcResult {
  const gross = Math.max(0, input.gross);
  const cap =
    PAYROLL_RATES.baseSalaryForInsuranceCap * PAYROLL_RATES.insuranceCapMultiplier;
  const insuranceBase =
    input.insuranceSalary > 0 ? Math.min(input.insuranceSalary, cap) : 0;
  const insuranceEmployee = Math.round(insuranceBase * PAYROLL_RATES.employeeInsuranceRate);
  const insuranceEmployer = Math.round(insuranceBase * PAYROLL_RATES.employerInsuranceRate);
  const personalDeduction = PAYROLL_RATES.personalDeduction;
  const dependentDeduction =
    Math.max(0, Math.floor(input.dependentCount)) * PAYROLL_RATES.dependentDeduction;
  const taxableIncome = Math.max(
    0,
    gross - insuranceEmployee - personalDeduction - dependentDeduction
  );
  const personalIncomeTax = calculatePersonalIncomeTax(taxableIncome);
  const netPay = Math.round(gross - insuranceEmployee - personalIncomeTax);

  return {
    gross: Math.round(gross),
    insuranceBase,
    insuranceEmployee,
    insuranceEmployer,
    personalDeduction,
    dependentDeduction,
    taxableIncome: Math.round(taxableIncome),
    personalIncomeTax,
    netPay,
  };
}
