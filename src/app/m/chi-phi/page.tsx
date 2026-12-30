import { redirect } from "next/navigation";
import { MobileExpenseForm } from "@/components/mobile-expense-form";
import { getSession } from "@/lib/auth";
import { getMobileExpenseFormData } from "@/lib/queries/erp-queries";

export const dynamic = "force-dynamic";

export default async function MobileExpensePage({
  searchParams,
}: {
  searchParams: Promise<{ projectId?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login?next=/m/chi-phi");
  if (!["PM_SITE", "DESIGN", "SALES"].includes(session.user.role)) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <p className="font-semibold">Không có quyền khai báo chi phí hiện trường</p>
        <p className="mt-1 text-xs">Chức năng này dành cho Chỉ huy trưởng, Kỹ sư thiết kế và Kinh doanh được cấp ví tạm ứng.</p>
      </div>
    );
  }
  const [params, data] = await Promise.all([searchParams, getMobileExpenseFormData(session.user)]);

  return (
    <div className="space-y-3">
      <div>
        <h1 className="text-lg font-bold text-slate-900">Khai báo chi phí hiện trường</h1>
        <p className="text-xs text-slate-500">
          Quick Chips mục chi, gợi ý nội dung không dấu, ngày chi mặc định hôm nay, chụp ảnh chứng từ ngay tại công trình.
        </p>
      </div>
      <MobileExpenseForm
        projects={data.projects}
        categories={data.categories}
        templates={data.templates}
        defaultProjectId={params.projectId}
      />
    </div>
  );
}
