/**
 * Sổ nhật ký chung & báo cáo tài chính quản trị (rút gọn) từ dữ liệu nghiệp vụ ERPIRR.
 * Hệ thống tài khoản rút gọn theo TT200:
 * 111 Tiền mặt | 112 Tiền gửi NH | 131 Phải thu KH | 1331 Thuế GTGT được khấu trừ
 * 141 Tạm ứng | 154 Chi phí SXKD dở dang | 331 Phải trả NCC | 332 Phải trả thầu phụ
 * 3331 Thuế GTGT phải nộp | 334 Phải trả NLĐ | 511 Doanh thu | 632 Giá vốn
 */

export const ACCOUNT_NAMES: Record<string, string> = {
  "111": "Tiền mặt",
  "112": "Tiền gửi ngân hàng",
  "131": "Phải thu khách hàng",
  "1331": "Thuế GTGT được khấu trừ",
  "141": "Tạm ứng nội bộ",
  "152": "Nguyên liệu, vật liệu",
  "154": "Chi phí SXKD dở dang",
  "214": "Hao mòn tài sản cố định",
  "331": "Phải trả nhà cung cấp",
  "332": "Phải trả thầu phụ",
  "334": "Phải trả người lao động",
  "3331": "Thuế GTGT phải nộp",
  "511": "Doanh thu bán hàng & CCDV",
  "632": "Giá vốn công trình",
};

export interface JournalSourcePayment {
  id: string;
  paymentNo: string;
  direction: string;
  targetType: string;
  targetName: string;
  amount: number;
  paymentMethod: string;
  paymentDate: Date;
  referenceDocNo?: string | null;
  notes?: string | null;
}

export interface JournalSourceExpense {
  id: string;
  expenseNo: string;
  expenseCategory: string;
  description: string;
  amount: number;
  expenseDate: Date;
  status: string;
  /** Nguồn phát sinh để hạch toán đúng TK Có: CLAIM→141, DEPRECIATION→214, WARRANTY→152, DSR/OTHER→331 */
  sourceKind?: "CLAIM" | "DEPRECIATION" | "WARRANTY" | "DSR" | "OTHER";
}

export interface JournalSourceInvoice {
  id: string;
  invoiceNo: string;
  supplierName: string;
  amount: number;
  vatAmount: number;
  createdAt: Date;
  projectCode?: string | null;
}

export interface JournalSourceRetention {
  id: string;
  orderNo: string;
  subcontractorName: string;
  retentionHeldAmount: number;
  createdAt: Date;
  projectCode?: string | null;
}

export interface JournalSourceIpc {
  id: string;
  ipcNo: string;
  grossAmount: number;
  retentionDeducted: number;
  netPayableAmount: number;
  createdAt: Date;
  projectCode?: string | null;
}

export interface JournalLine {
  account: string;
  accountName: string;
  debit: number;
  credit: number;
}

export interface JournalEntry {
  id: string;
  date: Date;
  docNo: string;
  sourceType: "PAYMENT" | "EXPENSE" | "INVOICE" | "IPC";
  projectCode: string | null;
  description: string;
  lines: JournalLine[];
  totalDebit: number;
  totalCredit: number;
}

export function accountName(code: string): string {
  return ACCOUNT_NAMES[code] ?? `TK ${code}`;
}

function line(account: string, debit: number, credit: number): JournalLine {
  return {
    account,
    accountName: accountName(account),
    debit: Math.round(debit),
    credit: Math.round(credit),
  };
}

export function buildJournalEntries(input: {
  payments: Array<JournalSourcePayment & { projectCode?: string | null }>;
  expenses: Array<JournalSourceExpense & { projectCode?: string | null }>;
  invoices: JournalSourceInvoice[];
  ipcs: JournalSourceIpc[];
  retentions?: JournalSourceRetention[];
}): JournalEntry[] {
  const entries: JournalEntry[] = [];

  for (const p of input.payments) {
    const cashAccount = p.paymentMethod === "CASH" ? "111" : "112";
    const offsetAccount =
      p.direction === "INBOUND_AR"
        ? p.targetType === "ENGINEER"
          ? "141"
          : "131"
        : p.targetType === "WORKER"
          ? "334"
          : p.targetType === "SUBCONTRACTOR"
            ? "332"
            : p.targetType === "EXPENSE_CLAIM" || p.targetType === "ENGINEER"
              ? "141"
              : "331";
    entries.push({
      id: `PAY-${p.id}`,
      date: p.paymentDate,
      docNo: p.paymentNo,
      sourceType: "PAYMENT",
      projectCode: p.projectCode ?? null,
      description:
        p.direction === "INBOUND_AR"
          ? `Thu tiền ${p.targetName}${p.referenceDocNo ? ` (${p.referenceDocNo})` : ""}`
          : `Chi tiền ${p.targetName}${p.referenceDocNo ? ` (${p.referenceDocNo})` : ""}`,
      lines:
        p.direction === "INBOUND_AR"
          ? [line(cashAccount, p.amount, 0), line(offsetAccount, 0, p.amount)]
          : [line(offsetAccount, p.amount, 0), line(cashAccount, 0, p.amount)],
      totalDebit: Math.round(p.amount),
      totalCredit: Math.round(p.amount),
    });
  }

  for (const e of input.expenses) {
    if (!["APPROVED", "PAID"].includes(e.status)) continue;
    const creditAccount =
      e.sourceKind === "DEPRECIATION"
        ? "214"
        : e.sourceKind === "WARRANTY"
          ? "152"
          : e.sourceKind === "DSR" || e.sourceKind === "OTHER"
            ? "331"
            : "141";
    entries.push({
      id: `EXP-${e.id}`,
      date: e.expenseDate,
      docNo: e.expenseNo,
      sourceType: "EXPENSE",
      projectCode: e.projectCode ?? null,
      description: `Chi phí ${e.expenseCategory}: ${e.description}`,
      lines: [line("154", e.amount, 0), line(creditAccount, 0, e.amount)],
      totalDebit: Math.round(e.amount),
      totalCredit: Math.round(e.amount),
    });
  }

  for (const inv of input.invoices) {
    const vat = Math.max(0, inv.vatAmount);
    const preVat = Math.max(0, inv.amount - vat);
    const lines: JournalLine[] = [line("154", preVat, 0)];
    if (vat > 0) lines.push(line("1331", vat, 0));
    lines.push(line("331", 0, inv.amount));
    entries.push({
      id: `INV-${inv.id}`,
      date: inv.createdAt,
      docNo: inv.invoiceNo,
      sourceType: "INVOICE",
      projectCode: inv.projectCode ?? null,
      description: `Ghi nhận hóa đơn NCC ${inv.supplierName}`,
      lines,
      totalDebit: Math.round(inv.amount),
      totalCredit: Math.round(inv.amount),
    });
  }

  for (const ipc of input.ipcs) {
    const revenue = ipc.netPayableAmount + ipc.retentionDeducted;
    entries.push({
      id: `IPC-${ipc.id}`,
      date: ipc.createdAt,
      docNo: ipc.ipcNo,
      sourceType: "IPC",
      projectCode: ipc.projectCode ?? null,
      description: `Nghiệm thu thanh toán ${ipc.ipcNo}`,
      lines: [line("131", revenue, 0), line("511", 0, revenue)],
      totalDebit: Math.round(revenue),
      totalCredit: Math.round(revenue),
    });
  }

  for (const ret of input.retentions ?? []) {
    if (ret.retentionHeldAmount <= 0.009) continue;
    entries.push({
      id: `RET-${ret.id}`,
      date: ret.createdAt,
      docNo: ret.orderNo,
      sourceType: "EXPENSE",
      projectCode: ret.projectCode ?? null,
      description: `Giữ lại bảo hành ${Math.round(ret.retentionHeldAmount).toLocaleString("vi-VN")} đ — ${ret.subcontractorName}`,
      lines: [
        line("154", ret.retentionHeldAmount, 0),
        line("332", 0, ret.retentionHeldAmount),
      ],
      totalDebit: Math.round(ret.retentionHeldAmount),
      totalCredit: Math.round(ret.retentionHeldAmount),
    });
  }

  return entries.sort((a, b) => b.date.getTime() - a.date.getTime());
}

export function buildAccountBalances(entries: JournalEntry[]) {
  const map = new Map<string, { debit: number; credit: number }>();
  for (const entry of entries) {
    for (const l of entry.lines) {
      const current = map.get(l.account) ?? { debit: 0, credit: 0 };
      current.debit += l.debit;
      current.credit += l.credit;
      map.set(l.account, current);
    }
  }
  return Array.from(map.entries())
    .map(([account, b]) => ({
      account,
      accountName: accountName(account),
      debit: Math.round(b.debit),
      credit: Math.round(b.credit),
      balance: Math.round(b.debit - b.credit),
    }))
    .sort((a, b) => a.account.localeCompare(b.account));
}

/** Thuế GTGT đầu ra ước tính từ giá trị IPC theo thuế suất BOQ (giá đã gồm VAT). */
export function estimateOutputVat(grossAmount: number, vatRate: number): number {
  if (grossAmount <= 0 || vatRate <= 0) return 0;
  return Math.round((grossAmount * vatRate) / (1 + vatRate));
}
