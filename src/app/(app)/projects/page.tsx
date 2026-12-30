import { redirect } from "next/navigation";
import { CustomerCreateForm } from "@/components/customer-create-form";
import { ProjectCreateForm } from "@/components/project-create-form";
import { ProjectsSmartGrid } from "@/components/projects-smart-grid";
import { getSession } from "@/lib/auth";
import { getAccessibleProjectIds } from "@/lib/project-access";
import {
  getDashboardOverview,
  getProjectSavedViews,
} from "@/lib/queries/erp-queries";

export const dynamic = "force-dynamic";

export default async function ProjectsListPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const accessibleProjectIds = await getAccessibleProjectIds(session.user);
  const [{ projectRows, customers, provinces, users }, savedViews] = await Promise.all([
    getDashboardOverview(accessibleProjectIds),
    getProjectSavedViews(session.user.id),
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Quản lý Dự án & Dự toán BOQ
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Smart Grid kiểu bảng liên kết: tìm không dấu, lọc, gom nhóm, tổng hợp tài chính,
            lưu bộ lọc, xuất Excel và bấm dòng mở Side Drawer liên kết.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <CustomerCreateForm />
          <ProjectCreateForm customers={customers} provinces={provinces} />
        </div>
      </div>

      <ProjectsSmartGrid
        rows={projectRows}
        viewer={session.user}
        users={users}
        savedViews={savedViews}
      />
    </div>
  );
}
