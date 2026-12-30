import { Fragment } from "react";
import { ActionButton, EditModalButton } from "@/components/edit-modal";
import { ExportTableButton } from "@/components/export-table-button";
import { reconcilePaymentAction, unreconcilePaymentAction } from "@/app/accounting-actions";
import {
  buildAccountBalances,
  buildJournalEntries,
  estimateOutputVat,
} from "@/lib/accounting";
import { prisma } from "@/lib/db";
import { formatCompactVnd, formatDateVi, formatVnd } from "@/lib/format";
import { getDashboardOverview } from "@/lib/queries/erp-queries";

const DIRECTION_LABELS: Record<string, string> = {
  INBOUND_AR: "Thu (AR)",
  OUTBOUND_AP: "Chi (AP)",
};

export async function BankReconciliationPanel() {
  const payments = await prisma.payment.findMany({
    include: { project: { select: { code: true } } },
    orderBy: { paymentDate: "desc" },
    take: 500,
  });
  const todayIso = new Date().toISOString().slice(0, 10);
  const reconciled = payments.filter((p) => p.reconciledAt);
  const unreconciled = payments.filter((p) => !p.reconciledAt);
  const sumIn = (list: typeof payments) =>
    list.filter((p) => p.direction === "INBOUND_AR").reduce((s, p) => s + p.amount, 0);
  const sumOut = (list: typeof payments) =>
    list.filter((p) => p.direction === "OUTBOUND_AP").reduce((s, p) => s + p.amount, 0);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <p className="text-[11px] uppercase tracking-wide text-slate-500">Tổng thu đã ghi nhận</p>
          <p className="mt-0.5 text-lg font-bold text-emerald-700">{formatCompactVnd(sumIn(payments))}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <p className="text-[11px] uppercase tracking-wide text-slate-500">Tổng chi đã ghi nhận</p>
          <p className="mt-0.5 text-lg font-bold text-rose-600">{formatCompactVnd(sumOut(payments))}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <p className="text-[11px] uppercase tracking-wide text-slate-500">Đã đối chiếu ngân hàng</p>
          <p className="mt-0.5 text-lg font-bold text-emerald-700">{reconciled.length} phiếu</p>
          <p className="text-[11px] text-slate-500">Thu {formatCompactVnd(sumIn(reconciled))} · Chi {formatCompactVnd(sumOut(reconciled))}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <p className="text-[11px] uppercase tracking-wide text-slate-500">Chờ đối chiếu</p>
          <p className="mt-0.5 text-lg font-bold text-amber-700">{unreconciled.length} phiếu</p>
          <p className="text-[11px] text-slate-500">Thu {formatCompactVnd(sumIn(unreconciled))} · Chi {formatCompactVnd(sumOut(unreconciled))}</p>
        </div>
      </div>

      <div className="flex justify-end">
        <ExportTableButton
          fileName="ERPIRR-Doi-chieu-ngan-hang"
          sheetName="DoiChieuNH"
          headers={["Số phiếu", "Ngày", "Loại", "Dự án", "Đối tượng", "Chứng từ", "Phương thức", "Số tiền", "Mã GD NH", "Đã đối chiếu", "Người ĐC"]}
          rows={payments.map((p) => [
            p.paymentNo,
            formatDateVi(p.paymentDate),
            DIRECTION_LABELS[p.direction] ?? p.direction,
            p.project.code,
            p.targetName,
            p.referenceDocNo ?? "",
            p.paymentMethod,
            p.direction === "INBOUND_AR" ? Math.round(p.amount) : -Math.round(p.amount),
            p.bankRef ?? "",
            p.reconciledAt ? formatDateVi(p.reconciledAt) : "",
            p.reconciledBy ?? "",
          ])}
        />
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full min-w-[1000px] text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-2.5">Số phiếu</th>
              <th className="px-4 py-2.5">Ngày</th>
              <th className="px-4 py-2.5">Loại</th>
              <th className="px-4 py-2.5">Dự án</th>
              <th className="px-4 py-2.5">Đối tượng / Chứng từ</th>
              <th className="px-4 py-2.5 text-right">Số tiền</th>
              <th className="px-4 py-2.5">Mã GD NH / Đối chiếu</th>
              <th className="px-4 py-2.5 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {payments.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-slate-500">Chưa có phiếu thu/chi nào.</td>
              </tr>
            )}
            {payments.map((p) => (
              <tr key={p.id} className="text-xs">
                <td className="px-4 py-2.5 font-mono font-bold text-slate-800">{p.paymentNo}</td>
                <td className="px-4 py-2.5 text-slate-600">{formatDateVi(p.paymentDate)}</td>
                <td className="px-4 py-2.5">
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                      p.direction === "INBOUND_AR"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : "border-rose-200 bg-rose-50 text-rose-700"
                    }`}
                  >
                    {DIRECTION_LABELS[p.direction] ?? p.direction}
                  </span>
                </td>
                <td className="px-4 py-2.5 font-mono text-slate-700">{p.project.code}</td>
                <td className="px-4 py-2.5 text-slate-700">
                  {p.targetName}
                  {p.referenceDocNo ? <span className="ml-1 text-slate-500">· {p.referenceDocNo}</span> : null}
                  {p.notes ? <p className="text-[11px] text-slate-400">{p.notes}</p> : null}
                </td>
                <td className={`px-4 py-2.5 text-right font-semibold tabular-nums ${p.direction === "INBOUND_AR" ? "text-emerald-700" : "text-rose-600"}`}>
                  {formatVnd(p.amount)}
                </td>
                <td className="px-4 py-2.5 text-slate-600">
                  {p.reconciledAt ? (
                    <>
                      <p className="font-semibold text-emerald-700">Đã ĐC {formatDateVi(p.reconciledAt)}</p>
                      <p className="text-[11px] text-slate-500">
                        {p.bankRef ? `Mã GD: ${p.bankRef} · ` : ""}{p.reconciledBy}
                      </p>
                    </>
                  ) : (
                    <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] text-amber-700">Chờ đối chiếu</span>
                  )}
                </td>
                <td className="px-4 py-2.5 text-right">
                  {p.reconciledAt ? (
                    <ActionButton
                      action={unreconcilePaymentAction}
                      fields={{ paymentId: p.id }}
                      label="Bỏ ĐC"
                      confirmText={`Bỏ đối chiếu ngân hàng phiếu ${p.paymentNo}?`}
                      className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                    />
                  ) : (
                    <EditModalButton
                      title={`Đối chiếu ngân hàng ${p.paymentNo}`}
                      description={`${p.targetName} · ${formatVnd(p.amount)} · ${formatDateVi(p.paymentDate)}`}
                      action={reconcilePaymentAction}
                      hiddenFields={{ paymentId: p.id }}
                      fields={[
                        { name: "bankRef", label: "Mã giao dịch ngân hàng", placeholder: "VD: FT2612XXXX", fullWidth: true },
                        { name: "reconciledDate", label: "Ngày đối chiếu", type: "date", defaultValue: todayIso, fullWidth: true },
                      ]}
                      triggerLabel="Đối chiếu"
                      triggerClassName="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                      submitLabel="Xác nhận đối chiếu"
                      showIcon={false}
                    />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export async function LedgerPanel() {
  const [payments, expenses, invoices, ipcs] = await Promise.all([
    prisma.payment.findMany({
      include: { project: { select: { code: true } } },
      orderBy: { paymentDate: "desc" },
      take: 500,
    }),
    prisma.projectExpense.findMany({
      where: { status: { in: ["APPROVED", "PAID"] } },
      include: { project: { select: { code: true } } },
      orderBy: { expenseDate: "desc" },
      take: 500,
    }),
    prisma.purchaseInvoice.findMany({
      include: { supplier: { select: { name: true } }, project: { select: { code: true } } },
      orderBy: { createdAt: "desc" },
      take: 500,
    }),
    prisma.invoiceIpc.findMany({
      include: { project: { select: { code: true } } },
      orderBy: { createdAt: "desc" },
      take: 500,
    }),
  ]);

  const entries = buildJournalEntries({
    payments: payments.map((p) => ({
      id: p.id,
      paymentNo: p.paymentNo,
      direction: p.direction,
      targetType: p.targetType,
      targetName: p.targetName,
      amount: p.amount,
      paymentMethod: p.paymentMethod,
      paymentDate: p.paymentDate,
      referenceDocNo: p.referenceDocNo,
      projectCode: p.project.code,
    })),
    expenses: expenses.map((e) => ({
      id: e.id,
      expenseNo: e.expenseNo,
      expenseCategory: e.expenseCategory,
      description: e.description,
      amount: e.amount,
      expenseDate: e.expenseDate,
      status: e.status,
      projectCode: e.project.code,
    })),
    invoices: invoices.map((inv) => ({
      id: inv.id,
      invoiceNo: inv.invoiceNo,
      supplierName: inv.supplier.name,
      amount: inv.amount,
      vatAmount: inv.vatAmount,
      createdAt: inv.createdAt,
      projectCode: inv.project?.code ?? null,
    })),
    ipcs: ipcs.map((ipc) => ({
      id: ipc.id,
      ipcNo: ipc.ipcNo,
      grossAmount: ipc.grossAmount,
      retentionDeducted: ipc.retentionDeducted,
      netPayableAmount: ipc.netPayableAmount,
      createdAt: ipc.createdAt,
      projectCode: ipc.project.code,
    })),
  });

  const balances = buildAccountBalances(entries);
  const totalDebit = entries.reduce((s, e) => s + e.totalDebit, 0);
  const totalCredit = entries.reduce((s, e) => s + e.totalCredit, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-3 text-xs">
          <span className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-800">
            {entries.length} bút toán
          </span>
          <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 font-semibold text-emerald-700">
            Tổng Nợ: {formatCompactVnd(totalDebit)}
          </span>
          <span className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 font-semibold text-sky-700">
            Tổng Có: {formatCompactVnd(totalCredit)}
          </span>
          {Math.abs(totalDebit - totalCredit) < 1 && (
            <span className="rounded-lg border border-emerald-200 bg-white px-3 py-1.5 font-semibold text-emerald-700">Cân đối Nợ – Có ✓</span>
          )}
        </div>
        <ExportTableButton
          fileName="ERPIRR-Nhat-ky-chung"
          sheetName="NhatKyChung"
          headers={["Ngày", "Số chứng từ", "Loại", "Dự án", "Diễn giải", "Tài khoản", "Tên tài khoản", "Nợ", "Có"]}
          rows={entries.flatMap((e) =>
            e.lines.map((l) => [
              formatDateVi(e.date),
              e.docNo,
              e.sourceType,
              e.projectCode ?? "",
              e.description,
              l.account,
              l.accountName,
              l.debit,
              l.credit,
            ])
          )}
        />
      </div>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold text-slate-900">Số dư tài khoản (phát sinh luỹ kế)</h3>
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[620px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Tài khoản</th>
                <th className="px-4 py-2.5 text-right">Phát sinh Nợ</th>
                <th className="px-4 py-2.5 text-right">Phát sinh Có</th>
                <th className="px-4 py-2.5 text-right">Số dư Nợ / (Có)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {balances.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-center text-slate-500">Chưa có bút toán nào.</td>
                </tr>
              )}
              {balances.map((b) => (
                <tr key={b.account} className="text-xs">
                  <td className="px-4 py-2 font-medium text-slate-800">
                    <span className="mr-1.5 font-mono text-emerald-700">{b.account}</span> {b.accountName}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">{formatVnd(b.debit)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{formatVnd(b.credit)}</td>
                  <td className={`px-4 py-2 text-right font-semibold tabular-nums ${b.balance >= 0 ? "text-slate-900" : "text-rose-600"}`}>
                    {formatVnd(b.balance)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold text-slate-900">Nhật ký chung ({entries.length} bút toán gần nhất)</h3>
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[960px] text-left text-xs">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2">Ngày / Chứng từ</th>
                <th className="px-3 py-2">Dự án</th>
                <th className="px-3 py-2">Diễn giải</th>
                <th className="px-3 py-2">Tài khoản</th>
                <th className="px-3 py-2 text-right">Nợ</th>
                <th className="px-3 py-2 text-right">Có</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {entries.slice(0, 150).map((e) => (
                <Fragment key={e.id}>
                  {e.lines.map((l, idx) => (
                    <tr key={`${e.id}-${idx}`} className={idx === e.lines.length - 1 ? "border-b border-slate-200" : ""}>
                      {idx === 0 && (
                        <>
                          <td rowSpan={e.lines.length} className="px-3 py-2 align-top">
                            <p className="font-medium text-slate-700">{formatDateVi(e.date)}</p>
                            <p className="font-mono text-[11px] font-bold text-emerald-700">{e.docNo}</p>
                          </td>
                          <td rowSpan={e.lines.length} className="px-3 py-2 align-top font-mono text-slate-600">{e.projectCode ?? "—"}</td>
                          <td rowSpan={e.lines.length} className="px-3 py-2 align-top text-slate-700">{e.description}</td>
                        </>
                      )}
                      <td className="px-3 py-1.5 text-slate-700">
                        <span className="font-mono font-semibold text-slate-800">{l.account}</span> — {l.accountName}
                      </td>
                      <td className="px-3 py-1.5 text-right tabular-nums text-slate-800">{l.debit ? formatVnd(l.debit) : "—"}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums text-slate-800">{l.credit ? formatVnd(l.credit) : "—"}</td>
                    </tr>
                  ))}
                </Fragment>
              ))}
              {entries.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center text-slate-500">Chưa có bút toán nào.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {entries.length > 150 && (
          <p className="text-[11px] text-slate-500">Đang hiển thị 150 bút toán mới nhất · dùng “Xuất Excel” để tải toàn bộ {entries.length} bút toán.</p>
        )}
      </section>
    </div>
  );
}

export async function VatPanel() {
  const [invoices, ipcs, approvedBoqs] = await Promise.all([
    prisma.purchaseInvoice.findMany({
      include: { supplier: { select: { name: true } }, project: { select: { code: true } } },
      orderBy: { createdAt: "desc" },
      take: 500,
    }),
    prisma.invoiceIpc.findMany({
      include: { project: { select: { code: true } } },
      orderBy: { createdAt: "desc" },
      take: 500,
    }),
    prisma.boqVersion.findMany({
      where: { status: "APPROVED" },
      orderBy: { versionNo: "desc" },
      select: { projectId: true, vatRate: true },
    }),
  ]);

  const vatRateByProject = new Map<string, number>();
  for (const boq of approvedBoqs) {
    if (!vatRateByProject.has(boq.projectId)) vatRateByProject.set(boq.projectId, boq.vatRate);
  }

  const outputRows = ipcs.map((ipc) => {
    const vatRate = vatRateByProject.get(ipc.projectId) ?? 0.08;
    const outputVat = estimateOutputVat(ipc.grossAmount, vatRate);
    return {
      id: ipc.id,
      ipcNo: ipc.ipcNo,
      date: ipc.createdAt,
      projectCode: ipc.project.code,
      grossAmount: ipc.grossAmount,
      vatRate,
      outputVat,
    };
  });
  const inputRows = invoices.map((inv) => ({
    id: inv.id,
    invoiceNo: inv.invoiceNo,
    date: inv.createdAt,
    supplierName: inv.supplier.name,
    projectCode: inv.project?.code ?? "—",
    amount: inv.amount,
    vatRate: inv.vatRate,
    vatAmount: inv.vatAmount,
  }));

  const outputTotal = outputRows.reduce((s, r) => s + r.outputVat, 0);
  const inputTotal = inputRows.reduce((s, r) => s + r.vatAmount, 0);
  const payable = outputTotal - inputTotal;

  const projectMap = new Map<string, { projectCode: string; outputVat: number; inputVat: number }>();
  for (const r of outputRows) {
    const row = projectMap.get(r.projectCode) ?? { projectCode: r.projectCode, outputVat: 0, inputVat: 0 };
    row.outputVat += r.outputVat;
    projectMap.set(r.projectCode, row);
  }
  for (const r of inputRows) {
    const row = projectMap.get(r.projectCode) ?? { projectCode: r.projectCode, outputVat: 0, inputVat: 0 };
    row.inputVat += r.vatAmount;
    projectMap.set(r.projectCode, row);
  }
  const projectRows = Array.from(projectMap.values()).map((r) => ({
    ...r,
    payable: r.outputVat - r.inputVat,
  }));

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-slate-500">Thuế GTGT đầu ra (ước tính)</p>
          <p className="mt-1 text-xl font-bold text-emerald-700">{formatVnd(outputTotal)}</p>
          <p className="mt-1 text-[11px] text-slate-500">Tính từ giá trị IPC theo thuế suất BOQ đã duyệt (mặc định 8% nếu chưa có BOQ duyệt).</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-slate-500">Thuế GTGT đầu vào</p>
          <p className="mt-1 text-xl font-bold text-sky-700">{formatVnd(inputTotal)}</p>
          <p className="mt-1 text-[11px] text-slate-500">Theo hóa đơn NCC đã nhập thuế suất VAT.</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-slate-500">GTGT còn phải nộp / (được khấu trừ)</p>
          <p className={`mt-1 text-xl font-bold ${payable >= 0 ? "text-rose-600" : "text-emerald-700"}`}>{formatVnd(payable)}</p>
        </div>
      </div>
      <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
        Báo cáo thuế mang tính quản trị nội bộ, tổng hợp từ chứng từ trên ERPIRR — không thay thế tờ khai thuế chính thức.
      </p>

      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">Tổng hợp GTGT theo dự án</h3>
          <ExportTableButton
            fileName="ERPIRR-Thue-GTGT"
            sheetName="GTGT"
            headers={["Dự án", "Đầu ra ước tính", "Đầu vào", "Còn phải nộp/(khấu trừ)"]}
            rows={projectRows.map((r) => [r.projectCode, Math.round(r.outputVat), Math.round(r.inputVat), Math.round(r.payable)])}
          />
        </div>
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[620px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Dự án</th>
                <th className="px-4 py-2.5 text-right">Đầu ra ước tính</th>
                <th className="px-4 py-2.5 text-right">Đầu vào</th>
                <th className="px-4 py-2.5 text-right">Phải nộp / (Khấu trừ)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {projectRows.length === 0 && (
                <tr><td colSpan={4} className="px-4 py-6 text-center text-slate-500">Chưa có dữ liệu hóa đơn/IPC.</td></tr>
              )}
              {projectRows.map((r) => (
                <tr key={r.projectCode} className="text-xs">
                  <td className="px-4 py-2 font-mono font-bold text-slate-700">{r.projectCode}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{formatVnd(r.outputVat)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{formatVnd(r.inputVat)}</td>
                  <td className={`px-4 py-2 text-right font-semibold tabular-nums ${r.payable >= 0 ? "text-rose-600" : "text-emerald-700"}`}>{formatVnd(r.payable)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold text-slate-900">Chi tiết GTGT đầu vào ({inputRows.length} hóa đơn)</h3>
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[820px] text-left text-xs">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2">Số HĐ</th>
                <th className="px-3 py-2">Ngày</th>
                <th className="px-3 py-2">NCC</th>
                <th className="px-3 py-2">Dự án</th>
                <th className="px-3 py-2 text-right">Tổng gồm VAT</th>
                <th className="px-3 py-2 text-right">Thuế suất</th>
                <th className="px-3 py-2 text-right">Tiền VAT</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {inputRows.length === 0 && (
                <tr><td colSpan={7} className="px-3 py-6 text-center text-slate-500">Chưa có hóa đơn NCC.</td></tr>
              )}
              {inputRows.map((r) => (
                <tr key={r.id}>
                  <td className="px-3 py-2 font-mono font-bold text-slate-800">{r.invoiceNo}</td>
                  <td className="px-3 py-2 text-slate-600">{formatDateVi(r.date)}</td>
                  <td className="px-3 py-2 text-slate-700">{r.supplierName}</td>
                  <td className="px-3 py-2 font-mono text-slate-600">{r.projectCode}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatVnd(r.amount)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{Math.round(r.vatRate * 100)}%</td>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums text-sky-700">{formatVnd(r.vatAmount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold text-slate-900">Chi tiết GTGT đầu ra theo IPC ({outputRows.length})</h3>
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[720px] text-left text-xs">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2">Số IPC</th>
                <th className="px-3 py-2">Ngày</th>
                <th className="px-3 py-2">Dự án</th>
                <th className="px-3 py-2 text-right">Giá trị nghiệm thu</th>
                <th className="px-3 py-2 text-right">Thuế suất</th>
                <th className="px-3 py-2 text-right">VAT đầu ra</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {outputRows.length === 0 && (
                <tr><td colSpan={6} className="px-3 py-6 text-center text-slate-500">Chưa có IPC nào.</td></tr>
              )}
              {outputRows.map((r) => (
                <tr key={r.id}>
                  <td className="px-3 py-2 font-mono font-bold text-slate-800">{r.ipcNo}</td>
                  <td className="px-3 py-2 text-slate-600">{formatDateVi(r.date)}</td>
                  <td className="px-3 py-2 font-mono text-slate-600">{r.projectCode}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatVnd(r.grossAmount)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{Math.round(r.vatRate * 100)}%</td>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums text-emerald-700">{formatVnd(r.outputVat)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

export async function FinancialStatementsPanel() {
  const [ipcs, overview, openMilestones, ipcsRetention, allInvoices, allPayments, stockBalances, fixedAssets] =
    await Promise.all([
      prisma.invoiceIpc.findMany({ select: { projectId: true, grossAmount: true } }),
      getDashboardOverview(null),
      prisma.paymentMilestone.aggregate({ _sum: { amount: true }, where: { status: { in: ["PENDING", "READY"] } } }),
      prisma.invoiceIpc.aggregate({ _sum: { retentionDeducted: true } }),
      prisma.purchaseInvoice.findMany({ select: { amount: true, paidAmount: true, status: true } }),
      prisma.payment.findMany({ select: { direction: true, amount: true } }),
      prisma.stockBalance.findMany({ include: { item: { select: { standardCost: true } } } }),
      prisma.fixedAsset.findMany({ include: { depreciations: { select: { amount: true } } } }),
    ]);

  const revenueTotal = ipcs.reduce((s, i) => s + i.grossAmount, 0);
  const costTotal = overview.projectRows.reduce((s, p) => s + p.finance.totalActualCost, 0);
  const grossProfit = revenueTotal - costTotal;
  const margin = revenueTotal > 0 ? Math.round((grossProfit / revenueTotal) * 1000) / 10 : 0;

  const revenueByProject = new Map<string, number>();
  for (const ipc of ipcs) {
    revenueByProject.set(ipc.projectId, (revenueByProject.get(ipc.projectId) ?? 0) + ipc.grossAmount);
  }
  const projectPnl = overview.projectRows.map((p) => {
    const revenue = revenueByProject.get(p.id) ?? 0;
    const cost = p.finance.totalActualCost;
    const profit = revenue - cost;
    return {
      id: p.id,
      code: p.code,
      name: p.name,
      revenue,
      cost,
      profit,
      margin: revenue > 0 ? Math.round((profit / revenue) * 1000) / 10 : 0,
    };
  });

  const arTotal = (openMilestones._sum.amount ?? 0) + (ipcsRetention._sum.retentionDeducted ?? 0);
  const apTotal = allInvoices.reduce((s, inv) => s + Math.max(0, inv.amount - inv.paidAmount), 0);
  const cashNet = allPayments.reduce(
    (s, p) => s + (p.direction === "INBOUND_AR" ? p.amount : -p.amount),
    0
  );
  const inventoryValue = stockBalances.reduce(
    (s, b) => s + b.onHandBaseQty * b.item.standardCost,
    0
  );
  const fixedAssetsNet = fixedAssets.reduce((s, a) => {
    const accum = a.depreciations.reduce((sum, d) => sum + d.amount, 0);
    return s + Math.max(0, a.purchaseCost - accum);
  }, 0);
  const totalAssets = cashNet + arTotal + inventoryValue + fixedAssetsNet;
  const equity = totalAssets - apTotal;

  return (
    <div className="space-y-5">
      <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
        Báo cáo tài chính quản trị rút gọn (doanh thu ghi nhận theo IPC, chi phí thực tế dự án, tài sản – nợ phải trả luỹ kế). Không thay thế báo cáo tài chính pháp định.
      </p>

      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">Báo cáo kết quả kinh doanh (luỹ kế)</h3>
          <ExportTableButton
            fileName="ERPIRR-Ket-qua-kinh-doanh"
            sheetName="KQKD"
            headers={["Chỉ tiêu", "Số tiền (VNĐ)"]}
            rows={[
              ["Doanh thu ghi nhận theo IPC", Math.round(revenueTotal)],
              ["Tổng chi phí thi công thực tế", Math.round(costTotal)],
              ["Lợi nhuận gộp", Math.round(grossProfit)],
              ["Tỷ suất lợi nhuận (%)", margin],
            ]}
          />
        </div>
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[520px] text-left text-sm">
            <tbody className="divide-y divide-slate-100">
              <tr>
                <td className="px-4 py-2.5 font-medium text-slate-700">Doanh thu ghi nhận theo IPC</td>
                <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-slate-900">{formatVnd(revenueTotal)}</td>
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-medium text-slate-700">Tổng chi phí thi công thực tế (VT, NC, thầu phụ, CP công trình)</td>
                <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-rose-600">({formatVnd(costTotal)})</td>
              </tr>
              <tr className="bg-slate-50">
                <td className="px-4 py-2.5 font-bold text-slate-900">Lợi nhuận gộp</td>
                <td className={`px-4 py-2.5 text-right text-base font-bold tabular-nums ${grossProfit >= 0 ? "text-emerald-700" : "text-rose-600"}`}>
                  {formatVnd(grossProfit)} <span className="text-xs font-medium text-slate-500">({margin}%)</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold text-slate-900">P&amp;L theo dự án</h3>
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Dự án</th>
                <th className="px-4 py-2.5 text-right">Doanh thu IPC</th>
                <th className="px-4 py-2.5 text-right">Chi phí thực tế</th>
                <th className="px-4 py-2.5 text-right">Lợi nhuận</th>
                <th className="px-4 py-2.5 text-right">Tỷ suất</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {projectPnl.map((p) => (
                <tr key={p.id} className="text-xs">
                  <td className="px-4 py-2.5">
                    <span className="font-mono font-bold text-emerald-700">{p.code}</span> — {p.name}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{formatVnd(p.revenue)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{formatVnd(p.cost)}</td>
                  <td className={`px-4 py-2.5 text-right font-semibold tabular-nums ${p.profit >= 0 ? "text-emerald-700" : "text-rose-600"}`}>{formatVnd(p.profit)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{p.margin}%</td>
                </tr>
              ))}
              {projectPnl.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-6 text-center text-slate-500">Chưa có dự án.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold text-slate-900">Bảng cân đối kế toán rút gọn (tại thời điểm hiện tại)</h3>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs font-bold uppercase tracking-wide text-slate-600">Tài sản</div>
            <table className="w-full text-xs">
              <tbody className="divide-y divide-slate-100">
                <tr><td className="px-4 py-2 text-slate-700">Tiền &amp; tương đương (dòng tiền ròng luỹ kế)</td><td className="px-4 py-2 text-right tabular-nums">{formatVnd(cashNet)}</td></tr>
                <tr><td className="px-4 py-2 text-slate-700">Phải thu khách hàng (mốc chưa thu + bảo hành giữ lại)</td><td className="px-4 py-2 text-right tabular-nums">{formatVnd(arTotal)}</td></tr>
                <tr><td className="px-4 py-2 text-slate-700">Hàng tồn kho (theo giá vốn chuẩn)</td><td className="px-4 py-2 text-right tabular-nums">{formatVnd(inventoryValue)}</td></tr>
                <tr><td className="px-4 py-2 text-slate-700">Tài sản cố định &amp; ca máy (giá trị còn lại)</td><td className="px-4 py-2 text-right tabular-nums">{formatVnd(fixedAssetsNet)}</td></tr>
                <tr className="bg-slate-50 font-bold"><td className="px-4 py-2.5">Tổng tài sản</td><td className="px-4 py-2.5 text-right tabular-nums">{formatVnd(totalAssets)}</td></tr>
              </tbody>
            </table>
          </div>
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs font-bold uppercase tracking-wide text-slate-600">Nguồn vốn</div>
            <table className="w-full text-xs">
              <tbody className="divide-y divide-slate-100">
                <tr><td className="px-4 py-2 text-slate-700">Phải trả nhà cung cấp</td><td className="px-4 py-2 text-right tabular-nums">{formatVnd(apTotal)}</td></tr>
                <tr><td className="px-4 py-2 text-slate-700">Vốn chủ sở hữu / Lợi nhuận luỹ kế (cân đối)</td><td className="px-4 py-2 text-right tabular-nums">{formatVnd(equity)}</td></tr>
                <tr className="bg-slate-50 font-bold"><td className="px-4 py-2.5">Tổng nguồn vốn</td><td className="px-4 py-2.5 text-right tabular-nums">{formatVnd(apTotal + equity)}</td></tr>
              </tbody>
            </table>
          </div>
        </div>
        <p className="text-[11px] text-slate-500">
          Lợi nhuận gộp kỳ này (theo IPC) {formatVnd(grossProfit)}; chênh lệch với vốn chủ sở hữu phản ánh dòng tiền ròng, tồn kho, tài sản cố định và công nợ chưa quyết toán.
        </p>
      </section>
    </div>
  );
}
