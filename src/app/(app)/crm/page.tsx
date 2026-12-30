import { redirect } from "next/navigation";
import { CrmLeadsGrid, CrmQuotesGrid } from "@/components/erp-data-grids";
import { EditModalButton } from "@/components/edit-modal";
import { SectionTabs } from "@/components/section-tabs";
import { createLeadAction, createQuotationAction } from "@/app/crm-actions";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatCompactVnd } from "@/lib/format";

export const dynamic = "force-dynamic";

const STAGE_LABELS: Record<string, string> = {
  NEW: "Mới",
  CONTACTED: "Đã liên hệ",
  SURVEYING: "Khảo sát",
  QUOTED: "Đã báo giá",
  NEGOTIATION: "Thương lượng",
  WON: "Thắng",
  LOST: "Thua",
};
const STAGE_ORDER = ["NEW", "CONTACTED", "SURVEYING", "QUOTED", "NEGOTIATION", "WON", "LOST"];
const STAGE_OPTIONS = STAGE_ORDER.map((value) => ({ value, label: STAGE_LABELS[value] ?? value }));
const SOURCE_OPTIONS = [
  { value: "REFERRAL", label: "Giới thiệu" },
  { value: "WEBSITE", label: "Website" },
  { value: "FACEBOOK", label: "Facebook" },
  { value: "ZALO", label: "Zalo" },
  { value: "EVENT", label: "Sự kiện" },
  { value: "OTHER", label: "Khác" },
];
const QUOTE_STATUS_OPTIONS = [
  { value: "DRAFT", label: "Nháp" },
  { value: "SENT", label: "Đã gửi" },
  { value: "WON", label: "Thắng" },
  { value: "LOST", label: "Thua" },
  { value: "EXPIRED", label: "Hết hiệu lực" },
];

export default async function CrmPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/crm");
  if (!["DIRECTOR", "SALES"].includes(session.user.role)) redirect("/");

  const [leads, quotations, quotedAgg, customers, projects] = await Promise.all([
    prisma.crmLead.findMany({
      include: { customer: { select: { code: true, name: true } }, quotations: { select: { id: true } } },
      orderBy: [{ stage: "asc" }, { createdAt: "desc" }],
    }),
    prisma.quotation.findMany({
      include: {
        lead: { select: { leadNo: true, name: true } },
        customer: { select: { code: true, name: true } },
        project: { select: { code: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.quotation.aggregate({
      _sum: { amount: true },
      where: { status: { in: ["SENT", "DRAFT"] } },
    }),
    prisma.customer.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true, name: true } }),
    prisma.project.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true, name: true } }),
  ]);

  const pipelineTotal = leads
    .filter((l) => !["WON", "LOST"].includes(l.stage))
    .reduce((s, l) => s + (l.expectedValue * l.probability) / 100, 0);
  const wonTotal = leads.filter((l) => l.stage === "WON").reduce((s, l) => s + l.expectedValue, 0);
  const openCount = leads.filter((l) => !["WON", "LOST"].includes(l.stage)).length;
  const quotedTotal = quotedAgg._sum.amount ?? 0;

  const customerOptions = [
    { value: "", label: "Không liên kết khách hàng" },
    ...customers.map((c) => ({ value: c.id, label: `${c.code} — ${c.name}` })),
  ];
  const leadOptions = [
    { value: "", label: "Không gắn cơ hội" },
    ...leads.map((l) => ({ value: l.id, label: `${l.leadNo} — ${l.name}` })),
  ];
  const projectOptions = [
    { value: "", label: "Không gắn dự án" },
    ...projects.map((p) => ({ value: p.id, label: `${p.code} — ${p.name}` })),
  ];

  const leadRows = leads.map((l) => ({
    id: l.id,
    leadNo: l.leadNo,
    name: l.name,
    contactName: l.contactName,
    phone: l.phone,
    email: l.email,
    source: l.source,
    stage: l.stage,
    lostReason: l.lostReason,
    expectedValue: l.expectedValue,
    probability: l.probability,
    ownerName: l.ownerName,
    nextActionDate: l.nextActionDate ? l.nextActionDate.toISOString() : null,
    notes: l.notes,
    customerId: l.customerId,
    customerCode: l.customer?.code ?? null,
    customerName: l.customer?.name ?? null,
    quotationCount: l.quotations.length,
  }));

  const quoteRows = quotations.map((q) => ({
    id: q.id,
    quoteNo: q.quoteNo,
    title: q.title,
    amount: q.amount,
    status: q.status,
    validUntil: q.validUntil ? q.validUntil.toISOString() : null,
    customerCode: q.customer?.code ?? null,
    customerName: q.customer?.name ?? null,
    leadNo: q.lead?.leadNo ?? null,
    projectId: q.projectId,
    projectCode: q.project?.code ?? null,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">CRM &amp; Báo giá</h1>
          <p className="mt-1 text-sm text-slate-500">
            Pipeline cơ hội khách hàng, dự báo doanh thu theo xác suất, quản lý báo giá và chuyển thẳng cơ hội thắng sang Dự án.
          </p>
        </div>
        <EditModalButton
          title="Tạo cơ hội mới"
          action={createLeadAction}
          fields={[
            { name: "name", label: "Tên khách hàng / cơ hội *", required: true, fullWidth: true },
            { name: "contactName", label: "Người liên hệ" },
            { name: "phone", label: "Điện thoại" },
            { name: "email", label: "Email" },
            { name: "source", label: "Nguồn", type: "select", options: SOURCE_OPTIONS, defaultValue: "REFERRAL" },
            { name: "stage", label: "Giai đoạn", type: "select", options: STAGE_OPTIONS, defaultValue: "NEW" },
            { name: "expectedValue", label: "Giá trị dự kiến (VNĐ)", type: "number", min: 0, defaultValue: 0 },
            { name: "probability", label: "Xác suất (%)", type: "number", min: 0, max: 100, defaultValue: 10 },
            { name: "ownerName", label: "Phụ trách" },
            { name: "nextActionDate", label: "Ngày liên hệ tiếp theo", type: "date" },
            { name: "customerId", label: "Khách hàng liên kết", type: "select", options: customerOptions, fullWidth: true },
            { name: "notes", label: "Ghi chú", type: "textarea", fullWidth: true },
          ]}
          triggerLabel="+ Cơ hội mới"
          triggerClassName="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
          submitLabel="Lưu cơ hội"
          showIcon={false}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-slate-500">Cơ hội đang mở</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{openCount}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-slate-500">Giá trị pipeline (có trọng số)</p>
          <p className="mt-1 text-2xl font-bold text-sky-700">{formatCompactVnd(pipelineTotal)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-slate-500">Đã thắng</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">{formatCompactVnd(wonTotal)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-slate-500">Báo giá chờ / nháp</p>
          <p className="mt-1 text-2xl font-bold text-amber-700">{formatCompactVnd(quotedTotal)}</p>
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-4 xl:grid-cols-7">
        {STAGE_ORDER.map((stage) => {
          const stageLeads = leads.filter((l) => l.stage === stage);
          const sum = stageLeads.reduce((s, l) => s + l.expectedValue, 0);
          return (
            <div key={stage} className="rounded-lg border border-slate-200 bg-white p-2.5 text-center">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                {STAGE_LABELS[stage] ?? stage}
              </p>
              <p className="mt-1 text-sm font-bold text-slate-900">{stageLeads.length} cơ hội</p>
              <p className="text-[11px] text-slate-500">{formatCompactVnd(sum)}</p>
            </div>
          );
        })}
      </div>

      <SectionTabs
        tabs={[
          {
            id: "leads",
            label: `Pipeline (${leads.length})`,
            content: (
              <CrmLeadsGrid
                rows={leadRows}
                customerOptions={customerOptions}
                isDirector={session.user.role === "DIRECTOR"}
              />
            ),
          },
          {
            id: "quotes",
            label: `Báo giá (${quotations.length})`,
            content: (
              <div className="space-y-4">
                <div className="flex justify-end">
                  <EditModalButton
                    title="Tạo báo giá"
                    action={createQuotationAction}
                    fields={[
                      { name: "title", label: "Tên báo giá *", required: true, fullWidth: true },
                      { name: "leadId", label: "Cơ hội", type: "select", options: leadOptions },
                      { name: "customerId", label: "Khách hàng", type: "select", options: customerOptions },
                      { name: "projectId", label: "Dự án", type: "select", options: projectOptions },
                      { name: "amount", label: "Giá trị báo giá (VNĐ) *", type: "number", min: 1, required: true },
                      { name: "status", label: "Trạng thái", type: "select", options: QUOTE_STATUS_OPTIONS, defaultValue: "DRAFT" },
                      { name: "validUntil", label: "Hiệu lực đến", type: "date" },
                      { name: "notes", label: "Ghi chú", type: "textarea", fullWidth: true },
                    ]}
                    triggerLabel="+ Báo giá mới"
                    triggerClassName="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                    submitLabel="Lưu báo giá"
                    showIcon={false}
                  />
                </div>
                <CrmQuotesGrid rows={quoteRows} />
              </div>
            ),
          },
        ]}
      />
    </div>
  );
}
