import { redirect } from "next/navigation";
import { ActionButton } from "@/components/edit-modal";
import { runMaintenanceRemindersAction } from "@/app/maintenance-actions";
import { WarrantyWorkspace, type TicketRow, type WarrantyRow } from "@/components/warranty-workspace";
import { getSession } from "@/lib/auth";
import { getAccessibleProjectIds } from "@/lib/project-access";
import { getWarrantyWorkspace } from "@/lib/queries/erp-queries";

export const dynamic = "force-dynamic";

export default async function WarrantyPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const accessibleProjectIds = await getAccessibleProjectIds(session.user);
  const { projects, contracts, warranties, tickets } = await getWarrantyWorkspace(accessibleProjectIds);
  const canManage = ["DIRECTOR", "PM_SITE", "OM_TECH", "DESIGN"].includes(session.user.role);
  const canManageWarranty = ["DIRECTOR", "PM_SITE"].includes(session.user.role);
  const canDeleteTicket = session.user.role === "DIRECTOR";

  const warrantyRows: WarrantyRow[] = warranties.map((w) => ({
    id: w.id,
    contractNo: w.contract.contractNo,
    projectCode: w.project.code,
    projectName: w.project.name,
    startDate: w.startDate.toISOString(),
    endDate: w.endDate.toISOString(),
    maintenanceFrequency: w.maintenanceFrequency,
    nextPmDate: w.nextPmDate ? w.nextPmDate.toISOString() : null,
    ticketCount: w.tickets.length,
    openTicketCount: w.tickets.filter((t) => t.status !== "RESOLVED").length,
  }));

  const ticketRows: TicketRow[] = tickets.map((t) => ({
    id: t.id,
    ticketNo: t.ticketNo,
    projectCode: t.project.code,
    projectName: t.project.name,
    warrantyContractNo: t.warrantyRecord?.contract.contractNo ?? null,
    ticketType: t.ticketType,
    issueDescription: t.issueDescription,
    assignedTo: t.assignedTo,
    scheduledDate: t.scheduledDate ? t.scheduledDate.toISOString() : null,
    resolvedAt: t.resolvedAt ? t.resolvedAt.toISOString() : null,
    partsUsedCost: t.partsUsedCost,
    chargeAmount: t.chargeAmount,
    status: t.status,
    createdAt: "",
  }));

  const canScanReminders = ["DIRECTOR", "PM_SITE", "OM_TECH"].includes(session.user.role);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Bảo hành &amp; Dịch vụ O&amp;M</h1>
          <p className="mt-1 text-sm text-slate-500">
            Quản lý hồ sơ bảo hành theo hợp đồng, lịch bảo trì định kỳ và ticket sửa chữa / dịch vụ thu phí — Smart Grid, tìm không dấu, xuất Excel.
          </p>
        </div>
        {canScanReminders && (
          <ActionButton
            action={runMaintenanceRemindersAction}
            fields={{}}
            label="Quét nhắc bảo trì (30 ngày)"
            confirmText="Quét các hợp đồng bảo trì có lịch đến hạn trong 30 ngày tới và gửi thông báo in-app cho Giám đốc / PM / O&M?"
            className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
          />
        )}
      </div>
      <WarrantyWorkspace
        projects={projects}
        contracts={contracts.map((c) => ({ id: c.id, contractNo: c.contractNo, projectId: c.projectId }))}
        warranties={warrantyRows}
        tickets={ticketRows}
        canManage={canManage}
        canManageWarranty={canManageWarranty}
        canDeleteTicket={canDeleteTicket}
      />
    </div>
  );
}
