import { redirect } from "next/navigation";
import { ActionButton, EditModalButton } from "@/components/edit-modal";
import {
  addRfqLineAction,
  addRfqQuoteAction,
  awardRfqAction,
  createRfqAction,
  deleteRfqAction,
  deleteRfqLineAction,
  deleteRfqQuoteAction,
  setRfqStatusAction,
} from "@/app/rfq-actions";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatDateVi, formatNumber, formatVnd } from "@/lib/format";

export const dynamic = "force-dynamic";

const STATUS_LABELS: Record<string, string> = {
  OPEN: "Đang mời báo giá",
  CLOSED: "Đã chốt nhận giá",
  AWARDED: "Đã chọn NCC",
  CANCELLED: "Đã huỷ",
};

export default async function RfqPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/rfq");
  if (!["DIRECTOR", "PM_SITE", "WAREHOUSE", "ACCOUNTING"].includes(session.user.role)) redirect("/");

  const [rfqs, projects, items, suppliers] = await Promise.all([
    prisma.rfq.findMany({
      include: {
        project: { select: { code: true, name: true } },
        lines: { include: { item: { select: { sku: true, name: true } } } },
        quotes: { include: { supplier: { select: { name: true } } }, orderBy: { totalAmount: "asc" } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    prisma.project.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true, name: true } }),
    prisma.item.findMany({
      where: { itemType: { in: ["PRODUCT", "KIT"] } },
      orderBy: { sku: "asc" },
      select: { id: true, sku: true, name: true, baseUom: true },
    }),
    prisma.supplier.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true, name: true } }),
  ]);

  const projectOptions = projects.map((p) => ({ value: p.id, label: `${p.code} — ${p.name}` }));
  const itemOptions = items.map((i) => ({ value: i.id, label: `${i.sku} — ${i.name} (${i.baseUom})` }));
  const supplierOptions = suppliers.map((s) => ({ value: s.id, label: `${s.code} — ${s.name}` }));
  const isDirector = session.user.role === "DIRECTOR";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">RFQ &amp; So sánh báo giá nhà cung cấp</h1>
          <p className="mt-1 text-sm text-slate-500">
            Mời báo giá nhiều NCC theo dự án, so sánh giá – thời gian giao và chọn nhà cung cấp tối ưu.
          </p>
        </div>
        <EditModalButton
          title="Tạo yêu cầu báo giá (RFQ)"
          action={createRfqAction}
          fields={[
            { name: "projectId", label: "Dự án *", type: "select", options: projectOptions, required: true, fullWidth: true },
            { name: "title", label: "Tiêu đề RFQ *", placeholder: "VD: Mua bơm tăng áp & tủ điện", required: true, fullWidth: true },
            { name: "deadline", label: "Hạn nhận báo giá", type: "date" },
            { name: "itemId", label: "Vật tư / thiết bị *", type: "select", options: itemOptions, required: true, fullWidth: true },
            { name: "qty", label: "Số lượng *", type: "number", min: 1, step: "any", required: true },
            { name: "lineNote", label: "Yêu cầu kỹ thuật dòng hàng", fullWidth: true },
            { name: "notes", label: "Ghi chú RFQ", type: "textarea", fullWidth: true },
          ]}
          triggerLabel="+ RFQ mới"
          triggerClassName="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
          submitLabel="Lưu RFQ"
          showIcon={false}
        />
      </div>

      <div className="space-y-4">
        {rfqs.length === 0 && (
          <p className="rounded-xl border border-dashed border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
            Chưa có RFQ nào. Bấm “+ RFQ mới” để bắt đầu so sánh nhà cung cấp.
          </p>
        )}
        {rfqs.map((rfq) => {
          const bestQuoteId = rfq.quotes.length > 0 ? rfq.quotes[0].id : null;
          const selected = rfq.quotes.find((q) => q.isSelected);
          return (
            <section key={rfq.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <span className="font-mono text-xs font-bold text-emerald-700">{rfq.rfqNo}</span>{" "}
                  <h2 className="inline text-base font-bold text-slate-900">{rfq.title}</h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Dự án {rfq.project.code} — {rfq.project.name}
                    {rfq.deadline ? ` · Hạn ${formatDateVi(rfq.deadline)}` : ""} · Tạo bởi {rfq.createdBy} · {formatDateVi(rfq.createdAt)}
                  </p>
                  {rfq.notes && <p className="mt-1 text-xs text-slate-600">{rfq.notes}</p>}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                      rfq.status === "AWARDED"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : rfq.status === "OPEN"
                          ? "border-sky-200 bg-sky-50 text-sky-700"
                          : "border-slate-200 bg-slate-50 text-slate-600"
                    }`}
                  >
                    {STATUS_LABELS[rfq.status] ?? rfq.status}
                  </span>
                  {rfq.status === "OPEN" && (
                    <ActionButton
                      action={setRfqStatusAction}
                      fields={{ id: rfq.id, status: "CLOSED" }}
                      label="Chốt nhận giá"
                      className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                    />
                  )}
                  {rfq.status === "CLOSED" && (
                    <ActionButton
                      action={setRfqStatusAction}
                      fields={{ id: rfq.id, status: "OPEN" }}
                      label="Mở lại"
                      className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                    />
                  )}
                  {rfq.status !== "AWARDED" && (
                    <>
                      <ActionButton
                        action={setRfqStatusAction}
                        fields={{ id: rfq.id, status: "CANCELLED" }}
                        label="Huỷ RFQ"
                        confirmText={`Huỷ RFQ ${rfq.rfqNo}?`}
                        className="rounded-md border border-amber-200 bg-white px-2 py-1 text-[11px] font-semibold text-amber-700 hover:bg-amber-50"
                      />
                      {isDirector && (
                        <ActionButton
                          action={deleteRfqAction}
                          fields={{ id: rfq.id }}
                          label="Xoá"
                          confirmText={`Xoá RFQ ${rfq.rfqNo} — ${rfq.title}?`}
                          className="rounded-md border border-rose-200 bg-white px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50"
                        />
                      )}
                    </>
                  )}
                </div>
              </div>

              <div className="mt-3 grid gap-4 lg:grid-cols-2">
                <div>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Vật tư mời báo giá ({rfq.lines.length})
                    </h3>
                    {rfq.status === "OPEN" && (
                      <EditModalButton
                        title={`Thêm dòng vật tư — ${rfq.rfqNo}`}
                        action={addRfqLineAction}
                        hiddenFields={{ rfqId: rfq.id }}
                        fields={[
                          { name: "itemId", label: "Vật tư *", type: "select", options: itemOptions, required: true, fullWidth: true },
                          { name: "qty", label: "Số lượng *", type: "number", min: 1, step: "any", required: true },
                          { name: "note", label: "Ghi chú", fullWidth: true },
                        ]}
                        triggerLabel="+ Dòng"
                        submitLabel="Thêm dòng"
                        showIcon={false}
                      />
                    )}
                  </div>
                  <div className="space-y-1.5">
                    {rfq.lines.length === 0 && <p className="text-xs text-slate-500">Chưa có dòng nào.</p>}
                    {rfq.lines.map((l) => (
                      <div key={l.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                        <div>
                          <span className="font-mono text-[11px] font-bold text-emerald-700">{l.item.sku}</span>{" "}
                          <span className="font-medium text-slate-800">{l.item.name}</span>
                          {l.note && <p className="text-[11px] text-slate-500">{l.note}</p>}
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold tabular-nums">{formatNumber(l.qty)} {l.uom}</span>
                          {rfq.status === "OPEN" && (
                            <ActionButton
                              action={deleteRfqLineAction}
                              fields={{ id: l.id }}
                              label="×"
                              confirmText="Xoá dòng vật tư khỏi RFQ?"
                              className="rounded-md border border-rose-200 bg-white px-1.5 py-0.5 text-[11px] font-semibold text-rose-600"
                            />
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      So sánh báo giá NCC ({rfq.quotes.length})
                    </h3>
                    {rfq.status !== "AWARDED" && rfq.status !== "CANCELLED" && (
                      <EditModalButton
                        title={`Nhập báo giá NCC — ${rfq.rfqNo}`}
                        action={addRfqQuoteAction}
                        hiddenFields={{ rfqId: rfq.id }}
                        fields={[
                          { name: "supplierId", label: "Nhà cung cấp *", type: "select", options: supplierOptions, required: true, fullWidth: true },
                          { name: "totalAmount", label: "Tổng báo giá (VNĐ) *", type: "number", min: 1, required: true },
                          { name: "leadTimeDays", label: "Thời gian giao (ngày) *", type: "number", min: 0, defaultValue: 7, required: true },
                          { name: "notes", label: "Ghi chú / điều kiện", type: "textarea", fullWidth: true },
                        ]}
                        triggerLabel="+ Báo giá NCC"
                        submitLabel="Lưu báo giá"
                        showIcon={false}
                      />
                    )}
                  </div>
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full min-w-[480px] text-left text-xs">
                      <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                        <tr>
                          <th className="px-2.5 py-2">NCC</th>
                          <th className="px-2.5 py-2 text-right">Tổng giá</th>
                          <th className="px-2.5 py-2 text-right">Giao</th>
                          <th className="px-2.5 py-2">Ghi chú</th>
                          <th className="px-2.5 py-2 text-right">Chọn</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {rfq.quotes.length === 0 && (
                          <tr>
                            <td colSpan={5} className="px-3 py-4 text-center text-slate-500">Chưa có báo giá NCC.</td>
                          </tr>
                        )}
                        {rfq.quotes.map((q) => {
                          const isBest = q.id === bestQuoteId;
                          const isSelected = q.isSelected;
                          return (
                            <tr key={q.id} className={isSelected ? "bg-emerald-50/70" : isBest ? "bg-sky-50/50" : ""}>
                              <td className="px-2.5 py-2 font-medium text-slate-800">
                                {q.supplier.name}
                                {isBest && (
                                  <span className="ml-1 rounded bg-sky-100 px-1 py-0.5 text-[9px] font-bold text-sky-700">RẺ NHẤT</span>
                                )}
                                {isSelected && (
                                  <span className="ml-1 rounded bg-emerald-100 px-1 py-0.5 text-[9px] font-bold text-emerald-700">ĐÃ CHỌN</span>
                                )}
                              </td>
                              <td className="px-2.5 py-2 text-right font-semibold tabular-nums">{formatVnd(q.totalAmount)}</td>
                              <td className="px-2.5 py-2 text-right tabular-nums">{q.leadTimeDays} ngày</td>
                              <td className="px-2.5 py-2 text-slate-600">{q.notes || "—"}</td>
                              <td className="px-2.5 py-2 text-right">
                                <div className="flex flex-wrap justify-end gap-1">
                                  {isDirector && rfq.status !== "AWARDED" && (
                                    <ActionButton
                                      action={awardRfqAction}
                                      fields={{ quoteId: q.id }}
                                      label="Chọn NCC"
                                      confirmText={`Chọn ${q.supplier.name} (${formatVnd(q.totalAmount)}) cho RFQ ${rfq.rfqNo}?`}
                                      className="rounded-md border border-emerald-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50"
                                    />
                                  )}
                                  {rfq.status !== "AWARDED" && ["DIRECTOR", "WAREHOUSE", "ACCOUNTING"].includes(session.user.role) && (
                                    <ActionButton
                                      action={deleteRfqQuoteAction}
                                      fields={{ id: q.id }}
                                      label="×"
                                      confirmText={`Xoá báo giá của ${q.supplier.name}?`}
                                      className="rounded-md border border-rose-200 bg-white px-1.5 py-0.5 text-[11px] font-semibold text-rose-600"
                                    />
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {selected && (
                    <p className="mt-2 text-[11px] text-emerald-700">
                      Đã chọn <strong>{selected.supplier.name}</strong> — {formatVnd(selected.totalAmount)}, giao {selected.leadTimeDays} ngày. Có thể lập PO tại trang Mua hàng.
                    </p>
                  )}
                </div>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
