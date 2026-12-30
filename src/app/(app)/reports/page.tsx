import { redirect } from "next/navigation";
import {
  BankReconciliationPanel,
  FinancialStatementsPanel,
  LedgerPanel,
  VatPanel,
} from "@/components/accounting-panels";
import { ExportTableButton } from "@/components/export-table-button";
import { SectionTabs } from "@/components/section-tabs";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatCompactVnd, formatDateVi, formatVnd } from "@/lib/format";
import { getDashboardOverview } from "@/lib/queries/erp-queries";

export const dynamic = "force-dynamic";

type AgingBucket = "noDue" | "current" | "d1_30" | "d31_60" | "d60plus";

const BUCKET_LABELS: Record<AgingBucket, string> = {
  noDue: "Không có hạn",
  current: "Chưa đến hạn",
  d1_30: "Quá hạn 1–30 ngày",
  d31_60: "Quá hạn 31–60 ngày",
  d60plus: "Quá hạn > 60 ngày",
};
const BUCKET_ORDER: AgingBucket[] = ["current", "d1_30", "d31_60", "d60plus", "noDue"];

function bucketOf(dueDate: Date | null, today: Date): AgingBucket {
  if (!dueDate) return "noDue";
  const startOfToday = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const due = Date.UTC(dueDate.getUTCFullYear(), dueDate.getUTCMonth(), dueDate.getUTCDate());
  const days = Math.floor((startOfToday - due) / 86400000);
  if (days <= 0) return "current";
  if (days <= 30) return "d1_30";
  if (days <= 60) return "d31_60";
  return "d60plus";
}

function BucketBadge({ bucket }: { bucket: AgingBucket }) {
  const tone =
    bucket === "d60plus"
      ? "border-rose-200 bg-rose-50 text-rose-700"
      : bucket === "d31_60"
        ? "border-amber-200 bg-amber-50 text-amber-700"
        : bucket === "d1_30"
          ? "border-orange-200 bg-orange-50 text-orange-700"
          : bucket === "current"
            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
            : "border-slate-200 bg-slate-100 text-slate-600";
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium ${tone}`}>
      {BUCKET_LABELS[bucket]}
    </span>
  );
}

export default async function ReportsPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/reports");
  if (session.user.role !== "DIRECTOR" && session.user.role !== "ACCOUNTING") {
    redirect("/");
  }

  const today = new Date();
  const monthStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 11, 1));

  const [invoices, milestones, ipcs, payments, overview, purchaseOrders, subProgress] =
    await Promise.all([
    prisma.purchaseInvoice.findMany({
      where: { status: { not: "PAID" } },
      include: {
        supplier: { select: { name: true } },
        project: { select: { code: true } },
        po: { select: { poNo: true, totalAmount: true } },
      },
      orderBy: { dueDate: "asc" },
    }),
    prisma.paymentMilestone.findMany({
      where: { status: { in: ["PENDING", "READY"] } },
      include: {
        contract: {
          include: {
            project: { include: { customer: { select: { name: true } } } },
          },
        },
      },
      orderBy: { dueDate: "asc" },
    }),
    prisma.invoiceIpc.findMany({
      where: { retentionDeducted: { gt: 0 } },
      include: {
        contract: {
          include: { project: { include: { customer: { select: { name: true } } } } },
        },
      },
    }),
    prisma.payment.findMany({
      where: { paymentDate: { gte: monthStart } },
      select: { direction: true, amount: true, paymentDate: true },
    }),
    getDashboardOverview(null),
    prisma.purchaseOrder.findMany({
      include: { supplier: { select: { name: true } }, project: { select: { code: true } } },
      orderBy: { createdAt: "desc" },
      take: 300,
    }),
    prisma.subcontractProgress.findMany({
      include: {
        subcontractOrder: {
          include: {
            subcontractor: { select: { name: true } },
            project: { select: { code: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  // ---- AP: công nợ NCC ----
  const apRows = invoices
    .map((inv) => {
      const outstanding = Math.max(0, inv.amount - inv.paidAmount);
      return {
        id: inv.id,
        invoiceNo: inv.invoiceNo,
        supplierName: inv.supplier.name,
        projectCode: inv.project?.code ?? "—",
        poNo: inv.po?.poNo ?? null,
        amount: inv.amount,
        paidAmount: inv.paidAmount,
        outstanding,
        dueDate: inv.dueDate,
        bucket: bucketOf(inv.dueDate, today),
      };
    })
    .filter((r) => r.outstanding > 0.009)
    .sort((a, b) => BUCKET_ORDER.indexOf(a.bucket) - BUCKET_ORDER.indexOf(b.bucket));
  const apTotal = apRows.reduce((s, r) => s + r.outstanding, 0);

  // Đối chiếu hóa đơn NCC ↔ PO / hợp đồng
  const poReconMap = new Map<
    string,
    {
      poNo: string;
      supplierName: string;
      projectCode: string;
      poAmount: number;
      invoicedAmount: number;
      paidAmount: number;
    }
  >();
  for (const po of purchaseOrders) {
    poReconMap.set(po.id, {
      poNo: po.poNo,
      supplierName: po.supplier.name,
      projectCode: po.project?.code ?? "Kho chung",
      poAmount: po.totalAmount,
      invoicedAmount: 0,
      paidAmount: 0,
    });
  }
  for (const inv of invoices) {
    const key = inv.poId ?? `NO_PO:${inv.invoiceNo}`;
    const entry =
      poReconMap.get(key) ??
      {
        poNo: inv.po?.poNo ?? "Không gắn PO",
        supplierName: inv.supplier.name,
        projectCode: inv.project?.code ?? "—",
        poAmount: 0,
        invoicedAmount: 0,
        paidAmount: 0,
      };
    entry.invoicedAmount += inv.amount;
    entry.paidAmount += inv.paidAmount;
    poReconMap.set(key, entry);
  }
  const poReconRows = Array.from(poReconMap.values()).map((r) => ({
    ...r,
    remainingPo: r.poAmount > 0 ? Math.max(0, r.poAmount - r.invoicedAmount) : 0,
  }));

  // Tiền giữ lại bảo hành phải trả đội thầu phụ
  const subRetentionMap = new Map<
    string,
    { orderNo: string; subcontractorName: string; projectCode: string; certified: number; retention: number }
  >();
  for (const rec of subProgress) {
    const ord = rec.subcontractOrder;
    const entry = subRetentionMap.get(ord.id) ?? {
      orderNo: ord.orderNo,
      subcontractorName: ord.subcontractor.name,
      projectCode: ord.project.code,
      certified: 0,
      retention: 0,
    };
    entry.certified += rec.certifiedAmount;
    entry.retention += rec.retentionHeldAmount;
    subRetentionMap.set(ord.id, entry);
  }
  const subRetentionRows = Array.from(subRetentionMap.values()).filter((r) => r.retention > 0.009);
  const subRetentionTotal = subRetentionRows.reduce((s, r) => s + r.retention, 0);
  const apByBucket = BUCKET_ORDER.map((bucket) => ({
    bucket,
    count: apRows.filter((r) => r.bucket === bucket).length,
    amount: apRows.filter((r) => r.bucket === bucket).reduce((s, r) => s + r.outstanding, 0),
  }));

  // ---- AR: công nợ khách hàng (mốc chưa thu) + retention ----
  const arRows = milestones.map((m) => ({
    id: m.id,
    customerName: m.contract.project.customer.name,
    projectCode: m.contract.project.code,
    contractNo: m.contract.contractNo,
    milestoneName: m.milestoneName,
    amount: m.amount,
    dueDate: m.dueDate,
    status: m.status,
    bucket: bucketOf(m.dueDate, today),
  }));
  const arTotal = arRows.reduce((s, r) => s + r.amount, 0);
  const arByBucket = BUCKET_ORDER.map((bucket) => ({
    bucket,
    count: arRows.filter((r) => r.bucket === bucket).length,
    amount: arRows.filter((r) => r.bucket === bucket).reduce((s, r) => s + r.amount, 0),
  }));

  const retentionMap = new Map<
    string,
    { customerName: string; projectCode: string; contractNo: string; retention: number; ipcCount: number }
  >();
  for (const ipc of ipcs) {
    const key = ipc.contractId;
    const entry =
      retentionMap.get(key) ??
      {
        customerName: ipc.contract.project.customer.name,
        projectCode: ipc.contract.project.code,
        contractNo: ipc.contract.contractNo,
        retention: 0,
        ipcCount: 0,
      };
    entry.retention += ipc.retentionDeducted;
    entry.ipcCount += 1;
    retentionMap.set(key, entry);
  }
  const retentionRows = Array.from(retentionMap.entries()).map(([contractId, v]) => ({
    contractId,
    ...v,
  }));
  const retentionTotal = retentionRows.reduce((s, r) => s + r.retention, 0);

  // ---- Cashflow 12 tháng ----
  const cashMonths: Array<{ key: string; label: string; inAmount: number; outAmount: number; net: number }> = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - i, 1));
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    cashMonths.push({ key, label: `${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`, inAmount: 0, outAmount: 0, net: 0 });
  }
  const monthByKey = new Map(cashMonths.map((m) => [m.key, m]));
  for (const p of payments) {
    const d = p.paymentDate;
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    const bucket = monthByKey.get(key);
    if (!bucket) continue;
    if (p.direction === "INBOUND_AR") bucket.inAmount += p.amount;
    if (p.direction === "OUTBOUND_AP") bucket.outAmount += p.amount;
  }
  for (const m of cashMonths) m.net = m.inAmount - m.outAmount;
  const cashIn = cashMonths.reduce((s, m) => s + m.inAmount, 0);
  const cashOut = cashMonths.reduce((s, m) => s + m.outAmount, 0);

  // ---- Ngân sách vs cam kết ----
  const budgetRows = overview.projectRows.flatMap((p) =>
    p.finance.budgetVariances.map((bv) => ({
      projectCode: p.code,
      projectName: p.name,
      costCategory: bv.costCategory,
      budgetCap: bv.budgetCap,
      actualCost: bv.actualCost,
      committedCost: bv.committedCost,
      availableAfterCommit: bv.availableAfterCommit,
      utilizationPct: bv.utilizationPct,
      alertStatus: bv.alertStatus,
    }))
  );

  const BUDGET_LABELS: Record<string, string> = {
    MATERIAL: "Vật tư",
    INTERNAL_LABOR: "NC nội bộ",
    CASUAL_LABOR: "NC thời vụ",
    SUBCONTRACT: "Thầu phụ",
    EQUIPMENT_RENTAL: "Thuê máy",
    SITE_OVERHEAD: "Chi phí chung CT",
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Báo cáo &amp; Công nợ</h1>
        <p className="mt-1 text-sm text-slate-500">
          Công nợ nhà cung cấp (AP aging), công nợ khách hàng &amp; bảo hành giữ lại (AR), dòng tiền 12 tháng và đối soát ngân sách – cam kết – thực chi.
        </p>
      </div>

      <SectionTabs
        tabs={[
          {
            id: "ap",
            label: `Công nợ NCC (${apRows.length})`,
            content: (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="grid flex-1 grid-cols-2 gap-2 sm:grid-cols-5">
                    {apByBucket.map((b) => (
                      <div key={b.bucket} className="rounded-lg border border-slate-200 bg-white p-2.5">
                        <p className="text-[11px] text-slate-500">{BUCKET_LABELS[b.bucket]}</p>
                        <p className="mt-0.5 text-sm font-bold text-slate-900">{formatCompactVnd(b.amount)}</p>
                        <p className="text-[11px] text-slate-400">{b.count} hóa đơn</p>
                      </div>
                    ))}
                  </div>
                  <ExportTableButton
                    fileName="ERPIRR-Cong-no-NCC"
                    sheetName="AP"
                    headers={["Số hóa đơn", "Nhà cung cấp", "Dự án", "PO / HĐ", "Giá trị", "Đã trả", "Còn nợ", "Hạn thanh toán", "Nhóm tuổi nợ"]}
                    rows={apRows.map((r) => [
                      r.invoiceNo,
                      r.supplierName,
                      r.projectCode,
                      r.poNo ?? "Không gắn PO",
                      Math.round(r.amount),
                      Math.round(r.paidAmount),
                      Math.round(r.outstanding),
                      r.dueDate ? formatDateVi(r.dueDate) : "",
                      BUCKET_LABELS[r.bucket],
                    ])}
                  />
                </div>
                <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                  <table className="w-full min-w-[860px] text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5">Số hóa đơn</th>
                        <th className="px-4 py-2.5">Nhà cung cấp</th>
                        <th className="px-4 py-2.5">Dự án / PO</th>
                        <th className="px-4 py-2.5 text-right">Giá trị</th>
                        <th className="px-4 py-2.5 text-right">Đã trả</th>
                        <th className="px-4 py-2.5 text-right">Còn nợ</th>
                        <th className="px-4 py-2.5">Hạn TT</th>
                        <th className="px-4 py-2.5">Tuổi nợ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {apRows.length === 0 && (
                        <tr>
                          <td colSpan={8} className="px-4 py-8 text-center text-slate-500">Không có công nợ nhà cung cấp.</td>
                        </tr>
                      )}
                      {apRows.map((r) => (
                        <tr key={r.id}>
                          <td className="px-4 py-2.5 font-mono text-xs font-bold text-slate-800">{r.invoiceNo}</td>
                          <td className="px-4 py-2.5 text-slate-800">{r.supplierName}</td>
                          <td className="px-4 py-2.5 text-xs text-slate-600">
                            <span className="font-mono font-bold">{r.projectCode}</span>
                            {r.poNo ? <p className="text-[10px] text-slate-400">PO {r.poNo}</p> : null}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums">{formatVnd(r.amount)}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-emerald-700">{formatVnd(r.paidAmount)}</td>
                          <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-rose-600">{formatVnd(r.outstanding)}</td>
                          <td className="px-4 py-2.5 text-xs text-slate-600">{r.dueDate ? formatDateVi(r.dueDate) : "—"}</td>
                          <td className="px-4 py-2.5"><BucketBadge bucket={r.bucket} /></td>
                        </tr>
                      ))}
                    </tbody>
                    {apRows.length > 0 && (
                      <tfoot className="bg-slate-50 text-xs font-semibold text-slate-800">
                        <tr>
                          <td colSpan={5} className="px-4 py-2.5 text-right">Tổng còn nợ NCC</td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-rose-700">{formatVnd(apTotal)}</td>
                          <td colSpan={2} />
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>

                <div className="grid gap-4 lg:grid-cols-2">
                  <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900">Đối soát Hóa đơn NCC ↔ PO / Hợp đồng</h3>
                        <p className="text-[11px] text-slate-500">Đối chiếu giá trị PO với hóa đơn đã nhận và tiền đã thanh toán.</p>
                      </div>
                      <ExportTableButton
                        fileName="ERPIRR-Doi-chieu-PO-Hoa-don"
                        sheetName="POvsInvoice"
                        headers={["PO / HĐ", "NCC", "Dự án", "Giá trị PO", "Đã hóa đơn", "Đã thanh toán", "PO chưa hóa đơn"]}
                        rows={poReconRows.map((r) => [
                          r.poNo,
                          r.supplierName,
                          r.projectCode,
                          Math.round(r.poAmount),
                          Math.round(r.invoicedAmount),
                          Math.round(r.paidAmount),
                          Math.round(r.remainingPo),
                        ])}
                      />
                    </div>
                    <div className="overflow-x-auto rounded-lg border border-slate-200">
                      <table className="w-full min-w-[560px] text-left text-xs">
                        <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                          <tr>
                            <th className="px-2.5 py-2">PO / HĐ</th>
                            <th className="px-2.5 py-2">NCC / Dự án</th>
                            <th className="px-2.5 py-2 text-right">PO</th>
                            <th className="px-2.5 py-2 text-right">Hóa đơn</th>
                            <th className="px-2.5 py-2 text-right">Đã trả</th>
                            <th className="px-2.5 py-2 text-right">Chưa HĐ</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {poReconRows.length === 0 && (
                            <tr><td colSpan={6} className="px-3 py-5 text-center text-slate-500">Chưa có PO / hóa đơn.</td></tr>
                          )}
                          {poReconRows.map((r, idx) => (
                            <tr key={`${r.poNo}-${idx}`}>
                              <td className="px-2.5 py-2 font-mono font-semibold text-slate-800">{r.poNo}</td>
                              <td className="px-2.5 py-2 text-slate-600">{r.supplierName} <span className="font-mono text-[10px]">· {r.projectCode}</span></td>
                              <td className="px-2.5 py-2 text-right tabular-nums">{formatCompactVnd(r.poAmount)}</td>
                              <td className="px-2.5 py-2 text-right tabular-nums">{formatCompactVnd(r.invoicedAmount)}</td>
                              <td className="px-2.5 py-2 text-right tabular-nums text-emerald-700">{formatCompactVnd(r.paidAmount)}</td>
                              <td className={`px-2.5 py-2 text-right tabular-nums ${r.remainingPo > 0 ? "text-amber-700" : "text-slate-400"}`}>{formatCompactVnd(r.remainingPo)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">Tiền giữ lại bảo hành phải trả thầu phụ</h3>
                      <p className="text-[11px] text-slate-500">Tổng retention đã khấu trừ qua các đợt nghiệm thu giao khoán — chờ hoàn trả sau bảo hành.</p>
                    </div>
                    <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800">
                      Tổng phải trả thầu phụ: {formatVnd(subRetentionTotal)}
                    </p>
                    <div className="overflow-x-auto rounded-lg border border-slate-200">
                      <table className="w-full min-w-[520px] text-left text-xs">
                        <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                          <tr>
                            <th className="px-2.5 py-2">Giao khoán</th>
                            <th className="px-2.5 py-2">Đội thầu / Dự án</th>
                            <th className="px-2.5 py-2 text-right">Đã nghiệm thu</th>
                            <th className="px-2.5 py-2 text-right">Giữ lại</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {subRetentionRows.length === 0 && (
                            <tr><td colSpan={4} className="px-3 py-5 text-center text-slate-500">Chưa có khoản giữ lại thầu phụ.</td></tr>
                          )}
                          {subRetentionRows.map((r) => (
                            <tr key={r.orderNo}>
                              <td className="px-2.5 py-2 font-mono font-semibold text-slate-800">{r.orderNo}</td>
                              <td className="px-2.5 py-2 text-slate-600">{r.subcontractorName} <span className="font-mono text-[10px]">· {r.projectCode}</span></td>
                              <td className="px-2.5 py-2 text-right tabular-nums">{formatVnd(r.certified)}</td>
                              <td className="px-2.5 py-2 text-right font-semibold tabular-nums text-amber-700">{formatVnd(r.retention)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                </div>
              </div>
            ),
          },
          {
            id: "ar",
            label: `Công nợ KH (${arRows.length})`,
            content: (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="grid flex-1 grid-cols-2 gap-2 sm:grid-cols-5">
                    {arByBucket.map((b) => (
                      <div key={b.bucket} className="rounded-lg border border-slate-200 bg-white p-2.5">
                        <p className="text-[11px] text-slate-500">{BUCKET_LABELS[b.bucket]}</p>
                        <p className="mt-0.5 text-sm font-bold text-slate-900">{formatCompactVnd(b.amount)}</p>
                        <p className="text-[11px] text-slate-400">{b.count} mốc</p>
                      </div>
                    ))}
                  </div>
                  <ExportTableButton
                    fileName="ERPIRR-Cong-no-KH"
                    sheetName="AR"
                    headers={["Khách hàng", "Dự án", "Hợp đồng", "Mốc thanh toán", "Giá trị", "Hạn TT", "Trạng thái", "Tuổi nợ"]}
                    rows={arRows.map((r) => [
                      r.customerName,
                      r.projectCode,
                      r.contractNo,
                      r.milestoneName,
                      Math.round(r.amount),
                      r.dueDate ? formatDateVi(r.dueDate) : "",
                      r.status,
                      BUCKET_LABELS[r.bucket],
                    ])}
                  />
                </div>
                <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                  <table className="w-full min-w-[860px] text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5">Khách hàng</th>
                        <th className="px-4 py-2.5">Dự án / HĐ</th>
                        <th className="px-4 py-2.5">Mốc thanh toán</th>
                        <th className="px-4 py-2.5 text-right">Giá trị</th>
                        <th className="px-4 py-2.5">Hạn TT</th>
                        <th className="px-4 py-2.5">Tuổi nợ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {arRows.length === 0 && (
                        <tr>
                          <td colSpan={6} className="px-4 py-8 text-center text-slate-500">Không có mốc thanh toán nào chưa thu.</td>
                        </tr>
                      )}
                      {arRows.map((r) => (
                        <tr key={r.id}>
                          <td className="px-4 py-2.5 font-medium text-slate-800">{r.customerName}</td>
                          <td className="px-4 py-2.5 text-xs text-slate-600">
                            <span className="font-mono font-bold">{r.projectCode}</span> · {r.contractNo}
                          </td>
                          <td className="px-4 py-2.5 text-slate-700">{r.milestoneName}</td>
                          <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{formatVnd(r.amount)}</td>
                          <td className="px-4 py-2.5 text-xs text-slate-600">{r.dueDate ? formatDateVi(r.dueDate) : "—"}</td>
                          <td className="px-4 py-2.5"><BucketBadge bucket={r.bucket} /></td>
                        </tr>
                      ))}
                    </tbody>
                    {arRows.length > 0 && (
                      <tfoot className="bg-slate-50 text-xs font-semibold text-slate-800">
                        <tr>
                          <td colSpan={3} className="px-4 py-2.5 text-right">Tổng phải thu theo mốc</td>
                          <td className="px-4 py-2.5 text-right tabular-nums">{formatVnd(arTotal)}</td>
                          <td colSpan={2} />
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">Bảo hành giữ lại theo hợp đồng</h3>
                      <p className="text-xs text-slate-500">Phần retention đã khấu trừ khi thu IPC — theo dõi để hoàn trả sau bảo hành.</p>
                    </div>
                    <p className="text-sm font-bold text-slate-900">Tổng giữ lại: {formatVnd(retentionTotal)}</p>
                  </div>
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full min-w-[620px] text-left text-xs">
                      <thead className="bg-slate-50 uppercase text-slate-500">
                        <tr>
                          <th className="px-3 py-2">Khách hàng</th>
                          <th className="px-3 py-2">Dự án / HĐ</th>
                          <th className="px-3 py-2 text-right">Số IPC</th>
                          <th className="px-3 py-2 text-right">Giữ lại bảo hành</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {retentionRows.length === 0 && (
                          <tr>
                            <td colSpan={4} className="px-3 py-5 text-center text-slate-500">Chưa có khoản giữ lại bảo hành nào.</td>
                          </tr>
                        )}
                        {retentionRows.map((r) => (
                          <tr key={r.contractId}>
                            <td className="px-3 py-2 text-slate-800">{r.customerName}</td>
                            <td className="px-3 py-2 text-slate-600">
                              <span className="font-mono font-bold">{r.projectCode}</span> · {r.contractNo}
                            </td>
                            <td className="px-3 py-2 text-right">{r.ipcCount}</td>
                            <td className="px-3 py-2 text-right font-semibold text-slate-900">{formatVnd(r.retention)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            ),
          },
          {
            id: "cashflow",
            label: "Dòng tiền 12 tháng",
            content: (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-3 text-xs">
                    <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 font-semibold text-emerald-700">Thu: {formatCompactVnd(cashIn)}</span>
                    <span className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 font-semibold text-rose-700">Chi: {formatCompactVnd(cashOut)}</span>
                    <span className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-800">Ròng: {formatCompactVnd(cashIn - cashOut)}</span>
                  </div>
                  <ExportTableButton
                    fileName="ERPIRR-Dong-tien-12-thang"
                    sheetName="DongTien"
                    headers={["Tháng", "Thu (VNĐ)", "Chi (VNĐ)", "Ròng (VNĐ)"]}
                    rows={cashMonths.map((m) => [m.label, Math.round(m.inAmount), Math.round(m.outAmount), Math.round(m.net)])}
                  />
                </div>
                <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                  <table className="w-full min-w-[560px] text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5">Tháng</th>
                        <th className="px-4 py-2.5 text-right">Thu (INBOUND_AR)</th>
                        <th className="px-4 py-2.5 text-right">Chi (OUTBOUND_AP)</th>
                        <th className="px-4 py-2.5 text-right">Dòng tiền ròng</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {cashMonths.map((m) => (
                        <tr key={m.key}>
                          <td className="px-4 py-2.5 font-medium text-slate-800">{m.label}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-emerald-700">{formatVnd(m.inAmount)}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-rose-600">{formatVnd(m.outAmount)}</td>
                          <td className={`px-4 py-2.5 text-right font-semibold tabular-nums ${m.net >= 0 ? "text-emerald-700" : "text-rose-600"}`}>
                            {formatVnd(m.net)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-[11px] text-slate-500">
                  Gồm toàn bộ phiếu thu/chi dự án (thu mốc IPC, hoàn ứng ví, chi tạm ứng/phiếu chi/lương/thầu phụ và thanh toán NCC có gắn dự án).
                </p>
              </div>
            ),
          },
          {
            id: "ledger",
            label: "Nhật ký chung & Số dư TK",
            content: <LedgerPanel />,
          },
          {
            id: "financials",
            label: "Báo cáo tài chính",
            content: <FinancialStatementsPanel />,
          },
          {
            id: "vat",
            label: "Thuế GTGT",
            content: <VatPanel />,
          },
          {
            id: "bank",
            label: "Đối chiếu ngân hàng",
            content: <BankReconciliationPanel />,
          },
          {
            id: "budget",
            label: `Ngân sách & Cam kết (${budgetRows.length})`,
            content: (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-slate-500">
                    Trần ngân sách so với <strong>thực chi</strong> + <strong>cam kết</strong> (PO chưa nhận hàng, phần giá trị giao khoán chưa nghiệm thu).
                  </p>
                  <ExportTableButton
                    fileName="ERPIRR-Ngan-sach-Cam-ket"
                    sheetName="NganSach"
                    headers={["Mã DA", "Dự án", "Hạng mục", "Trần NS", "Thực tế", "Cam kết", "Còn khả dụng", "Tỷ lệ dùng (%)", "Cảnh báo"]}
                    rows={budgetRows.map((r) => [
                      r.projectCode,
                      r.projectName,
                      BUDGET_LABELS[r.costCategory] ?? r.costCategory,
                      Math.round(r.budgetCap),
                      Math.round(r.actualCost),
                      Math.round(r.committedCost),
                      Math.round(r.availableAfterCommit),
                      r.utilizationPct,
                      r.alertStatus,
                    ])}
                  />
                </div>
                <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                  <table className="w-full min-w-[960px] text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5">Dự án</th>
                        <th className="px-4 py-2.5">Hạng mục</th>
                        <th className="px-4 py-2.5 text-right">Trần NS</th>
                        <th className="px-4 py-2.5 text-right">Thực tế</th>
                        <th className="px-4 py-2.5 text-right">Cam kết</th>
                        <th className="px-4 py-2.5 text-right">Còn khả dụng</th>
                        <th className="px-4 py-2.5 text-right">% Dùng</th>
                        <th className="px-4 py-2.5">Cảnh báo</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {budgetRows.length === 0 && (
                        <tr>
                          <td colSpan={8} className="px-4 py-8 text-center text-slate-500">Chưa có dự án nào có trần ngân sách.</td>
                        </tr>
                      )}
                      {budgetRows.map((r, idx) => (
                        <tr key={`${r.projectCode}-${r.costCategory}-${idx}`}>
                          <td className="px-4 py-2.5 text-xs">
                            <span className="font-mono font-bold text-emerald-700">{r.projectCode}</span>
                            <p className="text-[11px] text-slate-500">{r.projectName}</p>
                          </td>
                          <td className="px-4 py-2.5 text-xs text-slate-700">{BUDGET_LABELS[r.costCategory] ?? r.costCategory}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums">{formatVnd(r.budgetCap)}</td>
                          <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{formatVnd(r.actualCost)}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-sky-700">{formatVnd(r.committedCost)}</td>
                          <td className={`px-4 py-2.5 text-right font-medium tabular-nums ${r.availableAfterCommit < 0 ? "text-rose-600" : "text-slate-700"}`}>
                            {formatVnd(r.availableAfterCommit)}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums">{r.utilizationPct}%</td>
                          <td className="px-4 py-2.5">
                            <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                              r.alertStatus === "OVER_BUDGET"
                                ? "border-rose-200 bg-rose-50 text-rose-700"
                                : r.alertStatus === "WARNING"
                                  ? "border-amber-200 bg-amber-50 text-amber-700"
                                  : "border-emerald-200 bg-emerald-50 text-emerald-700"
                            }`}>
                              {r.alertStatus === "OVER_BUDGET" ? "Vượt ngân sách" : r.alertStatus === "WARNING" ? "Sắp chạm trần" : "Trong ngân sách"}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ),
          },
        ]}
      />
    </div>
  );
}
