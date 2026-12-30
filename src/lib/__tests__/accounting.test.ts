import { describe, expect, it } from "vitest";
import {
  buildAccountBalances,
  buildJournalEntries,
  estimateOutputVat,
} from "../accounting";

const date = new Date("2026-12-15T00:00:00.000Z");

describe("accounting", () => {
  it("sinh bút toán cân đối Nợ/Có cho thu, chi, chi phí, hóa đơn NCC và IPC", () => {
    const entries = buildJournalEntries({
      payments: [
        {
          id: "p1",
          paymentNo: "PT-2026-00001",
          direction: "INBOUND_AR",
          targetType: "CUSTOMER",
          targetName: "Khách A",
          amount: 100_000_000,
          paymentMethod: "BANK_TRANSFER",
          paymentDate: date,
          projectCode: "DA-01",
        },
        {
          id: "p2",
          paymentNo: "PC-2026-00001",
          direction: "OUTBOUND_AP",
          targetType: "SUPPLIER",
          targetName: "NCC B",
          amount: 30_000_000,
          paymentMethod: "BANK_TRANSFER",
          paymentDate: date,
          projectCode: "DA-01",
        },
      ],
      expenses: [
        {
          id: "e1",
          expenseNo: "CP-2026-00001",
          expenseCategory: "SITE_MISC",
          description: "Chi phí hiện trường",
          amount: 5_000_000,
          expenseDate: date,
          status: "APPROVED",
          projectCode: "DA-01",
        },
        {
          id: "e2",
          expenseNo: "CP-2026-00002",
          expenseCategory: "SITE_MISC",
          description: "Nháp chưa duyệt",
          amount: 2_000_000,
          expenseDate: date,
          status: "DRAFT",
          projectCode: "DA-01",
        },
      ],
      invoices: [
        {
          id: "i1",
          invoiceNo: "HD-001",
          supplierName: "NCC B",
          amount: 54_000_000,
          vatAmount: 4_000_000,
          createdAt: date,
          projectCode: "DA-01",
        },
      ],
      ipcs: [
        {
          id: "ipc1",
          ipcNo: "IPC-2026-00001",
          grossAmount: 200_000_000,
          retentionDeducted: 10_000_000,
          netPayableAmount: 190_000_000,
          createdAt: date,
          projectCode: "DA-01",
        },
      ],
    });

    // 5 bút toán hợp lệ (2 phiếu tiền + 1 chi phí + 1 hóa đơn NCC + 1 IPC; bỏ qua chi phí DRAFT)
    expect(entries).toHaveLength(5);
    for (const entry of entries) {
      expect(entry.totalDebit).toBe(entry.totalCredit);
      const debitSum = entry.lines.reduce((s, l) => s + l.debit, 0);
      const creditSum = entry.lines.reduce((s, l) => s + l.credit, 0);
      expect(debitSum).toBe(creditSum);
    }

    const ipcEntry = entries.find((e) => e.sourceType === "IPC");
    expect(ipcEntry?.lines.find((l) => l.account === "131")?.debit).toBe(200_000_000);
    expect(ipcEntry?.lines.find((l) => l.account === "511")?.credit).toBe(200_000_000);

    const invoiceEntry = entries.find((e) => e.sourceType === "INVOICE");
    expect(invoiceEntry?.lines.find((l) => l.account === "154")?.debit).toBe(50_000_000);
    expect(invoiceEntry?.lines.find((l) => l.account === "1331")?.debit).toBe(4_000_000);
    expect(invoiceEntry?.lines.find((l) => l.account === "331")?.credit).toBe(54_000_000);

    const balances = buildAccountBalances(entries);
    const acc154 = balances.find((b) => b.account === "154");
    // 5tr chi phí + 50tr giá trị trước VAT hóa đơn NCC
    expect(acc154?.debit).toBe(55_000_000);
  });

  it("hạch toán đúng TK 141 cho tạm ứng/hoàn ứng kỹ sư và TK đối ứng theo nguồn chi phí", () => {
    const entries = buildJournalEntries({
      payments: [
        {
          id: "adv1",
          paymentNo: "PC-ADV-01",
          direction: "OUTBOUND_AP",
          targetType: "ENGINEER",
          targetName: "Kỹ sư A",
          amount: 10_000_000,
          paymentMethod: "BANK_TRANSFER",
          paymentDate: date,
          projectCode: "DA-01",
        },
        {
          id: "ref1",
          paymentNo: "PT-REF-01",
          direction: "INBOUND_AR",
          targetType: "ENGINEER",
          targetName: "Kỹ sư A",
          amount: 2_000_000,
          paymentMethod: "CASH",
          paymentDate: date,
          projectCode: "DA-01",
        },
      ],
      expenses: [
        {
          id: "e-claim",
          expenseNo: "CP-1",
          expenseCategory: "TRAVEL",
          description: "Xăng xe",
          amount: 1_000_000,
          expenseDate: date,
          status: "APPROVED",
          sourceKind: "CLAIM",
        },
        {
          id: "e-dep",
          expenseNo: "CP-2",
          expenseCategory: "EQUIPMENT_RENTAL",
          description: "Khấu hao TS-01",
          amount: 3_000_000,
          expenseDate: date,
          status: "APPROVED",
          sourceKind: "DEPRECIATION",
        },
        {
          id: "e-war",
          expenseNo: "CP-3",
          expenseCategory: "SITE_OVERHEAD",
          description: "Vật tư bảo hành",
          amount: 500_000,
          expenseDate: date,
          status: "APPROVED",
          sourceKind: "WARRANTY",
        },
        {
          id: "e-dsr",
          expenseNo: "CP-4",
          expenseCategory: "SITE_MISC",
          description: "Chi phí DSR",
          amount: 700_000,
          expenseDate: date,
          status: "APPROVED",
          sourceKind: "DSR",
        },
      ],
      invoices: [],
      ipcs: [],
    });

    const adv = entries.find((e) => e.docNo === "PC-ADV-01");
    expect(adv?.lines.find((l) => l.account === "141")?.debit).toBe(10_000_000);
    expect(adv?.lines.find((l) => l.account === "112")?.credit).toBe(10_000_000);

    const ref = entries.find((e) => e.docNo === "PT-REF-01");
    expect(ref?.lines.find((l) => l.account === "111")?.debit).toBe(2_000_000);
    expect(ref?.lines.find((l) => l.account === "141")?.credit).toBe(2_000_000);

    expect(entries.find((e) => e.docNo === "CP-1")?.lines.find((l) => l.account === "141")?.credit).toBe(1_000_000);
    expect(entries.find((e) => e.docNo === "CP-2")?.lines.find((l) => l.account === "214")?.credit).toBe(3_000_000);
    expect(entries.find((e) => e.docNo === "CP-3")?.lines.find((l) => l.account === "152")?.credit).toBe(500_000);
    expect(entries.find((e) => e.docNo === "CP-4")?.lines.find((l) => l.account === "331")?.credit).toBe(700_000);
  });

  it("ước tính thuế GTGT đầu ra từ giá trị IPC đã gồm VAT", () => {
    expect(estimateOutputVat(108_000_000, 0.08)).toBe(8_000_000);
    expect(estimateOutputVat(110_000_000, 0.1)).toBe(10_000_000);
    expect(estimateOutputVat(50_000_000, 0)).toBe(0);
  });
});
