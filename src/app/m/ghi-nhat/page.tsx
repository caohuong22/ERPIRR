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
