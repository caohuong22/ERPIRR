import { redirect } from "next/navigation";
import { MobileProjectsList } from "@/components/mobile-projects-list";
import { getSession } from "@/lib/auth";
import { getMobileProjects } from "@/lib/queries/erp-queries";

export const dynamic = "force-dynamic";

export default async function MobileProjectsPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/m/du-an");
  const projects = await getMobileProjects(session.user.id, session.user.role);

  return (
    <div className="space-y-3">
      <div>
        <h1 className="text-lg font-bold text-slate-900">Dự án của tôi</h1>
        <p className="text-xs text-slate-500">
          {projects.length} dự án · Tìm không dấu và gợi ý thông minh theo vị trí hiện trường.
        </p>
      </div>
      <MobileProjectsList projects={projects} />
    </div>
  );
}
