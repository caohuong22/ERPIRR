import { redirect } from "next/navigation";
import {
  ProcurementWorkspace,
  type InvoiceGridRow,
  type MrGridRow,
  type PoGridRow,
} from "@/components/procurement-workspace";
import { getSession } from "@/lib/auth";
import { getAccessibleProjectIds } from "@/lib/project-access";
import { getProcurementWorkspace } from "@/lib/queries/erp-queries";

export const dynamic = "force-dynamic";

export default async function ProcurementPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const role = session.user.role;

  const accessibleIds = await getAccessibleProjectIds(session.user);
  const data = await getProcurementWorkspace(accessibleIds);
  const allowedProjects = data.projects;

  const mrRows: MrGridRow[] = data.materialRequests.map((mr) => ({
    id: mr.id,
    mrNo: mr.mrNo,
    projectId: mr.projectId,
    projectCode: mr.project.code,
    projectName: mr.project.name,
    requestedBy: mr.requestedBy,
    requestType: mr.requestType,
    status: mr.status,
    overBoqFlag: mr.overBoqFlag,
    neededDate: mr.neededDate ? mr.neededDate.toISOString() : null,
    createdAt: mr.createdAt.toISOString(),
    poNos: mr.purchaseOrders.map((po) => po.poNo),
    lines: mr.lines.map((l) => ({
      sku: l.item.sku,
      name: l.item.name,
      qty: l.requestedQty,
      uom: l.uom,
      boqAllowedBaseQty: l.boqAllowedBaseQty,
    })),
  }));

  const poRows: PoGridRow[] = data.purchaseOrders.map((po) => ({
    id: po.id,
    poNo: po.poNo,
    supplierName: po.supplier.name,
    projectCode: po.project?.code ?? "—",
    materialRequestNo: po.materialRequest?.mrNo ?? null,
    status: po.status,
    expectedDeliveryDate: po.expectedDeliveryDate ? po.expectedDeliveryDate.toISOString() : null,
    totalAmount: po.totalAmount,
    createdAt: po.createdAt.toISOString(),
    lines: po.lines.map((l) => ({
      lineId: l.id,
      sku: l.item.sku,
      itemName: l.item.name,
      qty: l.qty,
      uom: l.uom,
      unitPrice: l.unitPrice,
      receivedBaseQty: l.receivedBaseQty,
    })),
  }));

  const invoiceRows: InvoiceGridRow[] = data.purchaseInvoices.map((inv) => ({
    id: inv.id,
    invoiceNo: inv.invoiceNo,
    supplierName: inv.supplier.name,
    projectCode: inv.project?.code ?? "—",
    poNo: inv.po?.poNo ?? null,
    amount: inv.amount,
    vatRate: inv.vatRate,
    vatAmount: inv.vatAmount,
    paidAmount: inv.paidAmount,
    payments: inv.payments.map((p) => ({
      id: p.id,
      paymentNo: p.paymentNo,
      amount: p.amount,
      paidAt: p.paidAt.toISOString(),
      createdBy: p.createdBy,
    })),
    outstanding: Math.round((inv.amount - inv.paidAmount) * 100) / 100,
    dueDate: inv.dueDate ? inv.dueDate.toISOString() : null,
    status: inv.status,
    notes: inv.notes,
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Mua hàng &amp; Đơn mua hàng (MR → PO → Nhập kho)</h1>
        <p className="mt-1 text-sm text-slate-500">
          Nhà cung cấp, yêu cầu vật tư theo dự án (đối chiếu định mức BOQ), đơn mua hàng và nhập kho theo PO — Smart Grid + xuất Excel.
        </p>
      </div>
      <ProcurementWorkspace
        projects={allowedProjects}
        items={data.items}
        suppliers={data.suppliers}
        warehouses={data.warehouses.map((w) => ({
          id: w.id,
          code: w.code,
          name: w.name,
          warehouseType: w.warehouseType,
        }))}
        materialRequests={mrRows}
        purchaseOrders={poRows}
        supplierInvoices={invoiceRows}
        canManageSupplier={role === "DIRECTOR" || role === "WAREHOUSE"}
        canCreateMr={["DIRECTOR", "WAREHOUSE", "DESIGN", "PM_SITE"].includes(role)}
        canCreatePo={role === "DIRECTOR" || role === "WAREHOUSE"}
        canReceive={role === "DIRECTOR" || role === "WAREHOUSE"}
        canPayInvoice={role === "DIRECTOR" || role === "ACCOUNTING"}
      />
    </div>
  );
}
