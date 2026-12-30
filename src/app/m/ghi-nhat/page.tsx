import { redirect } from "next/navigation";
import { MobileDsrForm } from "@/components/mobile-dsr-form";
import { getSession } from "@/lib/auth";
import { getMobileFieldData } from "@/lib/queries/erp-queries";

export const dynamic = "force-dynamic";

export default async function MobileFieldLogPage({
  searchParams,
}: {
  searchParams: Promise<{ projectId?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login?next=/m/ghi-nhat");
  if (!["DIRECTOR", "PM_SITE"].includes(session.user.role)) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <p className="font-semibold">Không có quyền lập nhật ký thi công (DSR)</p>
        <p className="mt-1 text-xs">Chức năng này chỉ dành cho Giám đốc và Chỉ huy trưởng (PM_SITE).</p>
      </div>
    );
  }
  const [params, data] = await Promise.all([searchParams, getMobileFieldData(session.user)]);

  return (
    <div className="space-y-3">
      <div>
        <h1 className="text-lg font-bold text-slate-900">Ghi nhật ký &amp; chấm công</h1>
        <p className="text-xs text-slate-500">
          Một phiếu DSR gọn cho hiện trường: công tác, khối lượng, nhiều thợ và ca sáng/chiều.
        </p>
      </div>
      <MobileDsrForm
        projects={data.projects}
        workers={data.workers}
        workItems={data.workItems}
        defaultProjectId={params.projectId}
      />
    </div>
  );
}
