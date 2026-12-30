import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ProjectEditForm } from "@/components/project-edit-form";
import { ProjectTabs } from "@/components/project-tabs";
import { StatusBadge } from "@/components/status-badge";
import { getSession } from "@/lib/auth";
import { formatNumber } from "@/lib/format";
import { canAccessProject, getProjectMemberRole } from "@/lib/project-access";
import { getProjectDetail, getProjectFormOptions } from "@/lib/queries/erp-queries";

export const dynamic = "force-dynamic";

export default async function ProjectDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await getSession();
  if (!session) notFound();
  if (!(await canAccessProject(session.user, id))) notFound();
  const [detail, formOptions, memberRole] = await Promise.all([
    getProjectDetail(id),
    getProjectFormOptions(),
    session.user.role === "PM_SITE" ? getProjectMemberRole(session.user.id, id) : Promise.resolve(null),
  ]);

  if (!detail) {
    notFound();
  }

  const role = session.user.role;
  const canCollectPayment = role === "DIRECTOR" || role === "ACCOUNTING";
  const canEditProject =
    role === "DIRECTOR" ||
    role === "SALES" ||
    (role === "PM_SITE" && memberRole === "PM");

  const {
    project,
    finance,
    activeBoq,
    explodedMaterials,
    catalogItems,
    subcontractors,
  } = detail;

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/projects"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Quay lại Danh sách Dự án</span>
        </Link>

        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-800">
                {project.code}
              </span>
              <StatusBadge value={project.segment} />
              <StatusBadge value={project.status} />
            </div>
            <h1 className="mt-2 text-2xl font-bold text-slate-900">
              {project.name}
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              {project.customer.name} • {project.siteAddress ?? "Chưa cập nhật địa chỉ"} •{" "}
              {formatNumber(project.totalAreaM2)} m²
            </p>
            <p className="mt-1 text-xs text-slate-500">
              PM/CHT: <strong>{project.pmName ?? "—"}</strong> • KS Thiết kế:{" "}
              <strong>{project.designEngineerName ?? "—"}</strong>
            </p>
          </div>
          {canEditProject && (
            <ProjectEditForm
              project={{
                id: project.id,
                code: project.code,
                name: project.name,
                customerId: project.customerId,
                segment: project.segment,
                status: project.status,
                provinceCode: project.provinceCode,
                communeCode: project.communeCode,
                siteAddress: project.siteAddress,
                addressDetail: project.addressDetail,
                lat: project.lat,
                lng: project.lng,
                siteRadiusM: project.siteRadiusM,
                totalAreaM2: project.totalAreaM2,
                pmName: project.pmName,
                designEngineerName: project.designEngineerName,
                startDate: project.startDate ? project.startDate.toISOString().slice(0, 10) : null,
                targetEndDate: project.targetEndDate ? project.targetEndDate.toISOString().slice(0, 10) : null,
              }}
              customers={formOptions.customers}
              provinces={formOptions.provinces}
            />
          )}
        </div>
      </div>

      <ProjectTabs
        projectId={project.id}
        surveys={project.surveys}
        zones={project.zones}
        boq={activeBoq}
        catalogItems={catalogItems}
        explodedMaterials={explodedMaterials}
        contracts={project.contracts.map((c) => ({
          ...c,
          milestones: c.milestones.map((m) => ({
            ...m,
            dueDate: m.dueDate ? m.dueDate.toISOString() : null,
          })),
        }))}
        subcontractors={subcontractors}
        subcontractOrders={project.subcontractOrders}
        tasks={project.tasks}
        qaqcForms={project.qaqcForms}
        payments={project.payments.map((p) => ({
          ...p,
          paymentDate: p.paymentDate.toISOString(),
        }))}
        stockMovements={project.stockMovements.map((m) => ({
          ...m,
          postedAt: m.postedAt.toISOString(),
        }))}
        finance={finance}
        canCollectPayment={canCollectPayment}
        canEditPlan={role === "DIRECTOR" || role === "DESIGN" || role === "PM_SITE"}
        canEditCommercial={role === "DIRECTOR" || role === "SALES"}
        canEditMilestones={role === "DIRECTOR" || role === "SALES" || role === "ACCOUNTING"}
        canEditField={role === "DIRECTOR" || role === "PM_SITE"}
        canApproveVo={role === "DIRECTOR"}
        canApproveBoq={role === "DIRECTOR"}
        canDeleteContract={role === "DIRECTOR"}
      />
    </div>
  );
}
