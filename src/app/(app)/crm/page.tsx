import { redirect } from "next/navigation";
import { ActionButton, EditModalButton } from "@/components/edit-modal";
import { SectionTabs } from "@/components/section-tabs";
import {
  createLeadAction,
  createQuotationAction,
  deleteLeadAction,
  deleteQuotationAction,
  updateLeadAction,
  updateLeadStageAction,
  updateQuotationStatusAction,
} from "@/app/crm-actions";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatCompactVnd, formatDateVi, formatVnd } from "@/lib/format";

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
const QUOTE_STATUS_LABELS: Record<string, string> = {
  DRAFT: "Nháp",
  SENT: "Đã gửi",
  WON: "Thắng",
  LOST: "Thua",
  EXPIRED: "Hết hiệu lực",
};
const QUOTE_STATUS_OPTIONS = Object.entries(QUOTE_STATUS_LABELS).map(([value, label]) => ({ value, label }));

export default async function CrmPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/crm");
  if (!["DIRECTOR", "SALES"].includes(session.user.role)) redirect("/");

  const [leads, quotations, customers, projects] = await Promise.all([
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
      take: 100,
    }),
    prisma.customer.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true, name: true } }),
    prisma.project.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true, name: true } }),
  ]);

  const pipelineTotal = leads
    .filter((l) => !["WON", "LOST"].includes(l.stage))
    .reduce((s, l) => s + (l.expectedValue * l.probability) / 100, 0);
  const wonTotal = leads.filter((l) => l.stage === "WON").reduce((s, l) => s + l.expectedValue, 0);
  const openCount = leads.filter((l) => !["WON", "LOST"].includes(l.stage)).length;
  const quotedTotal = quotations
    .filter((q) => q.status === "SENT" || q.status === "DRAFT")
    .reduce((s, q) => s + q.amount, 0);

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

  const leadFields = (l?: (typeof leads)[number]) => [
    { name: "name", label: "Tên khách hàng / cơ hội *", defaultValue: l?.name ?? "", required: true, fullWidth: true as const },
    { name: "contactName", label: "Người liên hệ", defaultValue: l?.contactName ?? "" },
    { name: "phone", label: "Điện thoại", defaultValue: l?.phone ?? "" },
    { name: "email", label: "Email", defaultValue: l?.email ?? "" },
    { name: "source", label: "Nguồn", type: "select" as const, options: SOURCE_OPTIONS, defaultValue: l?.source ?? "REFERRAL" },
    { name: "stage", label: "Giai đoạn", type: "select" as const, options: STAGE_OPTIONS, defaultValue: l?.stage ?? "NEW" },
    { name: "expectedValue", label: "Giá trị dự kiến (VNĐ)", type: "number" as const, min: 0, defaultValue: l?.expectedValue ?? 0 },
    { name: "probability", label: "Xác suất (%)", type: "number" as const, min: 0, max: 100, defaultValue: l?.probability ?? 10 },
    { name: "ownerName", label: "Phụ trách", defaultValue: l?.ownerName ?? "" },
    { name: "nextActionDate", label: "Ngày liên hệ tiếp theo", type: "date" as const, defaultValue: l?.nextActionDate ? l.nextActionDate.toISOString().slice(0, 10) : "" },
    ...(l
      ? []
      : [{ name: "customerId", label: "Khách hàng liên kết", type: "select" as const, options: customerOptions, fullWidth: true as const }]),
    { name: "notes", label: "Ghi chú", type: "textarea" as const, defaultValue: l?.notes ?? "", fullWidth: true as const },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">CRM &amp; Báo giá</h1>
          <p className="mt-1 text-sm text-slate-500">
            Pipeline cơ hội khách hàng, dự báo doanh thu theo xác suất và quản lý báo giá.
          </p>
        </div>
        <EditModalButton
          title="Tạo cơ hội mới"
          action={createLeadAction}
          fields={leadFields()}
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
            <div key={stage} className="rounded-lg border border-slate-200 bg-white p-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{STAGE_LABELS[stage]}</p>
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
              <div className="space-y-2.5">
                {leads.length === 0 && (
                  <p className="rounded-xl border border-dashed border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
                    Chưa có cơ hội nào.
                  </p>
                )}
                {leads.map((l) => (
                  <div key={l.id} className="rounded-xl border border-slate-200 bg-white p-4 text-xs">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <span className="font-mono text-[11px] font-bold text-emerald-700">{l.leadNo}</span>{" "}
                        <span className="text-sm font-bold text-slate-900">{l.name}</span>
                        <span className="ml-2 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                          {STAGE_LABELS[l.stage] ?? l.stage}
                        </span>
                        <p className="mt-1 text-slate-600">
                          {l.contactName ? `${l.contactName} · ` : ""}{l.phone ?? "—"} · {l.email ?? "—"}
                          {l.customer ? ` · KH ${l.customer.code}` : ""}
                        </p>
                        <p className="mt-1 text-slate-500">
                          Giá trị dự kiến <strong className="text-slate-800">{formatVnd(l.expectedValue)}</strong> · xác suất {l.probability}% · phụ trách {l.ownerName ?? "—"}
                          {l.nextActionDate ? ` · liên hệ tiếp ${formatDateVi(l.nextActionDate)}` : ""}
                        </p>
                        {l.notes && <p className="mt-1 text-slate-600">{l.notes}</p>}
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        {l.stage !== "WON" && l.stage !== "LOST" && (
                          <>
                            <ActionButton
                              action={updateLeadStageAction}
                              fields={{ id: l.id, stage: "WON" }}
                              label="Đánh dấu Thắng"
                              confirmText={`Chốt cơ hội ${l.leadNo} là THẮNG?`}
                              className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                            />
                            <ActionButton
                              action={updateLeadStageAction}
                              fields={{ id: l.id, stage: "LOST" }}
                              label="Thua"
                              confirmText={`Đánh dấu cơ hội ${l.leadNo} là THUA?`}
                              className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                            />
                          </>
                        )}
                        <EditModalButton
                          title={`Sửa cơ hội ${l.leadNo}`}
                          action={updateLeadAction}
                          hiddenFields={{ id: l.id }}
                          fields={leadFields(l)}
                          triggerLabel="Sửa"
                        />
                        {session.user.role === "DIRECTOR" && (
                          <ActionButton
                            action={deleteLeadAction}
                            fields={{ id: l.id }}
                            label="Xoá"
                            confirmText={`Xoá cơ hội ${l.leadNo} — ${l.name}?`}
                            className="rounded-md border border-rose-200 bg-white px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50"
                          />
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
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
                <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                  <table className="w-full min-w-[900px] text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5">Số BG</th>
                        <th className="px-4 py-2.5">Tên báo giá</th>
                        <th className="px-4 py-2.5">Khách hàng / Cơ hội / Dự án</th>
                        <th className="px-4 py-2.5 text-right">Giá trị</th>
                        <th className="px-4 py-2.5">Trạng thái</th>
                        <th className="px-4 py-2.5">Hiệu lực đến</th>
                        <th className="px-4 py-2.5 text-right">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {quotations.length === 0 && (
                        <tr>
                          <td colSpan={7} className="px-4 py-8 text-center text-slate-500">Chưa có báo giá nào.</td>
                        </tr>
                      )}
                      {quotations.map((q) => (
                        <tr key={q.id} className="text-xs">
                          <td className="px-4 py-2.5 font-mono font-bold text-emerald-700">{q.quoteNo}</td>
                          <td className="px-4 py-2.5 font-semibold text-slate-900">{q.title}</td>
                          <td className="px-4 py-2.5 text-slate-600">
                            {q.customer ? `${q.customer.code} — ${q.customer.name}` : "—"}
                            {q.lead ? ` · ${q.lead.leadNo}` : ""}
                            {q.project ? ` · ${q.project.code}` : ""}
                          </td>
                          <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{formatVnd(q.amount)}</td>
                          <td className="px-4 py-2.5">
                            <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                              {QUOTE_STATUS_LABELS[q.status] ?? q.status}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">{q.validUntil ? formatDateVi(q.validUntil) : "—"}</td>
                          <td className="px-4 py-2.5 text-right">
                            <div className="flex flex-wrap justify-end gap-1.5">
                              <EditModalButton
                                title={`Cập nhật trạng thái ${q.quoteNo}`}
                                action={updateQuotationStatusAction}
                                hiddenFields={{ id: q.id }}
                                fields={[
                                  { name: "status", label: "Trạng thái *", type: "select", options: QUOTE_STATUS_OPTIONS, defaultValue: q.status, required: true, fullWidth: true },
                                ]}
                                triggerLabel="Đổi trạng thái"
                              />
                              <ActionButton
                                action={deleteQuotationAction}
                                fields={{ id: q.id }}
                                label="Xoá"
                                confirmText={`Xoá báo giá ${q.quoteNo} — ${q.title}?`}
                                className="rounded-md border border-rose-200 bg-white px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50"
                              />
                            </div>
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
