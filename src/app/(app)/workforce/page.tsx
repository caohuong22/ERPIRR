import { deleteSubcontractorAction, deleteWorkItemCatalogAction, updateSubcontractorAction, updateWorkItemCatalogAction } from "@/app/workforce-actions";
import { EditModalButton } from "@/components/edit-modal";
import { StatusBadge } from "@/components/status-badge";
import { WorkersGrid, type WorkerGridRow } from "@/components/workforce-grid";
import { WorkforceForms } from "@/components/workforce-forms";
import { getSession } from "@/lib/auth";
import { formatDateVi, formatVnd } from "@/lib/format";
import { getAccessibleProjectIds } from "@/lib/project-access";
import { getWorkforceWorkspace } from "@/lib/queries/erp-queries";

export const dynamic = "force-dynamic";

const SPECIALTY_LABELS: Record<string, string> = {
  EXCAVATION: "Đào rãnh / San nền",
  PIPING: "Lắp đặt đường ống",
  ELECTRICAL_PUMP: "Điện & Trạm bơm",
};

export default async function WorkforcePage() {
  const session = await getSession();
  const accessibleProjectIds = session ? await getAccessibleProjectIds(session.user) : null;
  const { workers, subcontractors, workItems, settlements, projects } =
    await getWorkforceWorkspace(accessibleProjectIds);
  const role = session?.user.role ?? "";
  const canManageWorkers = role === "DIRECTOR" || role === "ACCOUNTING";
  const canEditSub = role === "DIRECTOR" || role === "PM_SITE" || role === "ACCOUNTING";
  const canDeleteMaster = role === "DIRECTOR";
  const canEditWorkItem = role === "DIRECTOR" || role === "DESIGN" || role === "PM_SITE";

  const workerRows: WorkerGridRow[] = workers.map((w) => ({
    id: w.id,
    code: w.code,
    fullName: w.fullName,
    phone: w.phone,
    workerType: w.workerType,
    skillLevel: w.skillLevel,
    isActive: w.isActive,
    monthlyBaseSalary: w.monthlyBaseSalary,
    dailyWageRate: w.dailyWageRate,
    defaultSiteAllowance: w.defaultSiteAllowance,
    contractNo: w.contractNo,
    contractType: w.contractType,
    contractStartDate: w.contractStartDate ? w.contractStartDate.toISOString() : null,
    contractEndDate: w.contractEndDate ? w.contractEndDate.toISOString() : null,
    insuranceSalary: w.insuranceSalary,
    dependentCount: w.dependentCount,
    totalUnits: w.timesheets.reduce((s, t) => s + t.workUnits, 0),
    totalCost: w.timesheets.reduce((s, t) => s + t.computedLaborCost, 0),
    timesheetCount: w.timesheets.length,
    recentTimesheets: w.timesheets.slice(0, 10).map((t) => ({
      id: t.id,
      workDate: t.workDate.toISOString(),
      projectCode: t.project.code,
      shift: t.shift,
      workUnits: t.workUnits,
      overtimeHours: t.overtimeHours,
      computedLaborCost: t.computedLaborCost,
      workTitle: t.assignedWorkNote,
    })),
    settlements: w.settlements.slice(0, 10).map((s) => ({
      id: s.id,
      docNo: s.docNo,
      projectCode: s.project.code,
      txType: s.txType,
      netPayableAmount: s.netPayableAmount,
      status: s.status,
      paidAt: s.paidAt ? s.paidAt.toISOString() : null,
    })),
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Quản lý Nhân công, Đội Khoán & Danh mục Công tác
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Thêm mới thợ nội bộ/công nhật, lập phiếu tạm ứng & chi lương dự án, quản lý thầu phụ và định mức đơn giá công tác.
        </p>
      </div>

      <WorkforceForms
        projects={projects}
        workers={workers}
        canManageWorkers={canManageWorkers}
        canCreateSub={canEditSub}
        canCreateWorkItem={canEditWorkItem}
      />

      {/* Workers Directory — Smart Grid */}
      <section className="space-y-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Danh sách Nhân công (Nội bộ &amp; Thời vụ)
          </h2>
          <p className="text-xs text-slate-500">
            {workers.length} nhân công · Bấm dòng để xem lịch sử chấm công, phiếu lương &amp; tạm ứng.
          </p>
        </div>
        <WorkersGrid rows={workerRows} canManageWorkers={canManageWorkers} />
      </section>

      {/* Subcontractors + Work Catalog + Settlements */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="mb-3 text-base font-semibold text-slate-900">
            Đội Thi công / Thầu phụ Giao khoán
          </h2>
          <div className="space-y-3 text-xs">
            {subcontractors.map((sub) => (
              <div
                key={sub.id}
                className="rounded-lg border border-slate-200 bg-slate-50 p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-900">
                    {sub.code} — {sub.name}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="rounded bg-slate-200 px-2 py-0.5 font-semibold text-slate-700">
                      {SPECIALTY_LABELS[sub.specialty] ?? sub.specialty}
                    </span>
                    {canEditSub && (
                      <EditModalButton
                        title={`Sửa thầu phụ ${sub.code}`}
                        action={updateSubcontractorAction}
                        hiddenFields={{ id: sub.id }}
                        fields={[
                          { name: "name", label: "Tên đội thi công / thầu phụ *", defaultValue: sub.name, required: true, fullWidth: true },
                          {
                            name: "specialty",
                            label: "Chuyên môn *",
                            type: "select",
                            options: [
                              { value: "EXCAVATION", label: "Đào rãnh / San nền" },
                              { value: "PIPING", label: "Lắp đặt đường ống" },
                              { value: "ELECTRICAL_PUMP", label: "Điện & Trạm bơm" },
                            ],
                            defaultValue: sub.specialty,
                            required: true,
                          },
                          { name: "phone", label: "Số điện thoại", defaultValue: sub.phone ?? "" },
                          { name: "bankAccount", label: "Số tài khoản", defaultValue: sub.bankAccount ?? "" },
                        ]}
                        deleteAction={canDeleteMaster ? deleteSubcontractorAction : undefined}
                        deleteConfirmText={`Xoá thầu phụ ${sub.code} — ${sub.name}?`}
                      />
                    )}
                  </span>
                </div>
                <div className="mt-1 text-slate-500">
                  SĐT: {sub.phone ?? "—"} • TK: {sub.bankAccount ?? "—"}
                </div>
                {sub.orders.length > 0 && (
                  <div className="mt-2 space-y-1 border-t border-slate-200 pt-2">
                    {sub.orders.map((ord) => (
                      <div key={ord.id} className="flex justify-between">
                        <span>
                          {ord.orderNo} ({ord.project.code}):{" "}
                          {ord.scopeDescription}
                        </span>
                        <span className="font-semibold text-emerald-700">
                          {formatVnd(ord.contractAmount)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="mb-3 text-base font-semibold text-slate-900">
            Phiếu Tạm ứng & Chi trả Lương Dự án
          </h2>
          <div className="space-y-2 text-xs">
            {settlements.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2"
              >
                <div>
                  <span className="font-bold text-slate-900">{s.docNo}</span> •{" "}
                  <span>{s.worker.fullName}</span>
                  <div className="text-[11px] text-slate-500">
                    {s.project.code} • {s.txType} • {formatDateVi(s.paidAt)}
                  </div>
                </div>
                <div className="text-right">
                  <span className="font-bold text-rose-600">
                    -{formatVnd(s.netPayableAmount)}
                  </span>
                  <div className="mt-0.5">
                    <StatusBadge value={s.status} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Work Item Catalog */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 className="mb-3 text-base font-semibold text-slate-900">
          Thư viện Đầu việc Công tác Chuẩn & Đơn giá Khoán
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {workItems.map((wi) => (
            <div
              key={wi.id}
              className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs"
            >
              <div className="flex items-start justify-between gap-1">
                <span className="font-mono font-bold text-emerald-700">
                  {wi.code}
                </span>
                {canEditWorkItem && (
                  <EditModalButton
                    title={`Sửa công tác ${wi.code}`}
                    action={updateWorkItemCatalogAction}
                    hiddenFields={{ id: wi.id }}
                    fields={[
                      { name: "name", label: "Tên công tác *", defaultValue: wi.name, required: true, fullWidth: true },
                      { name: "uom", label: "Đơn vị tính *", defaultValue: wi.uom, required: true },
                      { name: "defaultPieceRate", label: "Đơn giá khoán (VNĐ) *", type: "number", min: 0, defaultValue: wi.defaultPieceRate, required: true },
                      { name: "normManHours", label: "Định mức giờ công", type: "number", min: 0, defaultValue: wi.normManHours, fullWidth: true },
                    ]}
                    deleteAction={canDeleteMaster ? deleteWorkItemCatalogAction : undefined}
                    deleteConfirmText={`Xoá công tác ${wi.code} — ${wi.name}?`}
                  />
                )}
              </div>
              <p className="mt-1 font-semibold text-slate-900">{wi.name}</p>
              <p className="mt-1 text-slate-500">
                ĐVT: {wi.uom} • Khoán chuẩn:{" "}
                <strong>{formatVnd(wi.defaultPieceRate)}</strong>
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
