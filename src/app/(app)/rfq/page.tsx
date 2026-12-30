import { redirect } from "next/navigation";
import { RfqGrid } from "@/components/erp-data-grids";
import { EditModalButton } from "@/components/edit-modal";
import { createRfqAction } from "@/app/rfq-actions";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getAccessibleProjectIds } from "@/lib/project-access";

export const dynamic = "force-dynamic";

export default async function RfqPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/rfq");
  if (!["DIRECTOR", "PM_SITE", "WAREHOUSE", "ACCOUNTING"].includes(session.user.role)) redirect("/");

  const accessibleProjectIds = await getAccessibleProjectIds(session.user);
  const rfqWhere = Array.isArray(accessibleProjectIds)
    ? { projectId: { in: accessibleProjectIds } }
    : undefined;
  const projectWhere = Array.isArray(accessibleProjectIds)
    ? { id: { in: accessibleProjectIds } }
    : undefined;

  const [rfqs, projects, items, suppliers] = await Promise.all([
    prisma.rfq.findMany({
      where: rfqWhere,
      include: {
        project: { select: { code: true, name: true } },
        lines: { include: { item: { select: { sku: true, name: true } } } },
        quotes: { include: { supplier: { select: { name: true } } }, orderBy: { totalAmount: "asc" } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.project.findMany({
      where: projectWhere,
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true },
    }),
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

  const rows = rfqs.map((rfq) => ({
    id: rfq.id,
    rfqNo: rfq.rfqNo,
    title: rfq.title,
    projectId: rfq.projectId,
    projectCode: rfq.project.code,
    projectName: rfq.project.name,
    deadline: rfq.deadline ? rfq.deadline.toISOString() : null,
    status: rfq.status,
    notes: rfq.notes,
    lines: rfq.lines.map((l) => ({
      id: l.id,
      sku: l.item.sku,
      name: l.item.name,
      qty: l.qty,
      uom: l.uom,
      note: l.note,
    })),
    quotes: rfq.quotes.map((q) => ({
      id: q.id,
      supplierName: q.supplier.name,
      totalAmount: q.totalAmount,
      leadTimeDays: q.leadTimeDays,
      notes: q.notes,
      isSelected: q.isSelected,
    })),
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">RFQ &amp; So sánh báo giá nhà cung cấp</h1>
          <p className="mt-1 text-sm text-slate-500">
            Mời báo giá nhiều NCC theo dự án, tìm/lọc/gom nhóm và bấm dòng để mở bảng so sánh giá – thời gian giao và chọn NCC.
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

      <RfqGrid
        rows={rows}
        itemOptions={itemOptions}
        supplierOptions={supplierOptions}
        isDirector={session.user.role === "DIRECTOR"}
      />
    </div>
  );
}
