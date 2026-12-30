import { describe, expect, it } from "vitest";
import {
  calculatePersonalIncomeTax,
  computePayroll,
  PAYROLL_RATES,
} from "../payroll-calc";

describe("payroll-calc", () => {
  it("tính thuế TNCN lũy tiến từng phần theo tháng", () => {
    expect(calculatePersonalIncomeTax(0)).toBe(0);
    expect(calculatePersonalIncomeTax(5_000_000)).toBe(250_000);
    // 5tr đầu 5% + 5tr tiếp 10% = 250k + 500k
    expect(calculatePersonalIncomeTax(10_000_000)).toBe(750_000);
    // + 8tr tiếp 15% = 1.2tr => 1.95tr
    expect(calculatePersonalIncomeTax(18_000_000)).toBe(1_950_000);
    // + 14tr tiếp 20% = 2.8tr => 4.75tr
    expect(calculatePersonalIncomeTax(32_000_000)).toBe(4_750_000);
  });

  it("tính bảo hiểm NLĐ/DN trên lương đóng BHXH và giảm trừ gia cảnh", () => {
    const result = computePayroll({
      gross: 20_000_000,
      insuranceSalary: 10_000_000,
      dependentCount: 1,
    });
    expect(result.insuranceBase).toBe(10_000_000);
    expect(result.insuranceEmployee).toBe(1_050_000);
    expect(result.insuranceEmployer).toBe(2_150_000);
    // Chịu thuế = 20tr - 1.05tr - 11tr - 4.4tr = 3.55tr => thuế 5%
    expect(result.taxableIncome).toBe(3_550_000);
    expect(result.personalIncomeTax).toBe(177_500);
    expect(result.netPay).toBe(20_000_000 - 1_050_000 - 177_500);
  });

  it("áp trần đóng bảo hiểm 20 lần lương cơ sở và bỏ qua bảo hiểm khi lương đóng = 0", () => {
    const high = computePayroll({
      gross: 100_000_000,
      insuranceSalary: 90_000_000,
      dependentCount: 0,
    });
    const cap =
      PAYROLL_RATES.baseSalaryForInsuranceCap * PAYROLL_RATES.insuranceCapMultiplier;
    expect(high.insuranceBase).toBe(cap);
    expect(high.insuranceEmployee).toBe(Math.round(cap * 0.105));

    const casual = computePayroll({ gross: 5_000_000, insuranceSalary: 0, dependentCount: 0 });
    expect(casual.insuranceBase).toBe(0);
    expect(casual.insuranceEmployee).toBe(0);
    expect(casual.taxableIncome).toBe(0);
    expect(casual.personalIncomeTax).toBe(0);
    expect(casual.netPay).toBe(5_000_000);
  });
});
