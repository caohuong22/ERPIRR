import { redirect } from "next/navigation";
import { StaffManager, type StaffRow } from "@/components/staff-manager";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function StaffPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/staff");
  if (session.user.role !== "DIRECTOR") redirect("/");

  const users = await prisma.user.findMany({
    orderBy: [{ createdAt: "asc" }],
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
      createdAt: true,
      _count: { select: { projectMembers: true } },
    },
  });

  const rows: StaffRow[] = users.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    isActive: u.isActive,
    createdAt: u.createdAt.toISOString(),
    projectCount: u._count.projectMembers,
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Nhân viên &amp; Tài khoản</h1>
        <p className="mt-1 text-sm text-slate-500">
          Thêm, sửa vai trò, đặt lại mật khẩu, tạm ngưng hoặc xoá tài khoản nhân viên. Nhân viên đang hoạt động
          sẽ xuất hiện trong danh sách phân công dự án, ví tạm ứng, chấm công và mọi form nghiệp vụ.
        </p>
      </div>

      <StaffManager rows={rows} currentUserId={session.user.id} />
    </div>
  );
}
