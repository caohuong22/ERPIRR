import { prisma } from "@/lib/db";

export interface ProjectAccessUser {
  id: string;
  role: string;
}

/**
 * Các vai trò điều phối toàn cục được xem/tác động mọi công trình.
 * Vai trò hiện trường (DESIGN, PM_SITE, OM_TECH) chỉ làm việc trên dự án có trong ProjectMember.
 */
const EXEMPT_ROLES = new Set(["DIRECTOR", "ACCOUNTING", "WAREHOUSE", "SALES"]);

export function isProjectScopeExempt(role: string): boolean {
  return EXEMPT_ROLES.has(role);
}

/** Trả về null nếu được xem tất cả dự án; ngược lại là danh sách projectId được phân công. */
export async function getAccessibleProjectIds(
  user: ProjectAccessUser
): Promise<string[] | null> {
  if (isProjectScopeExempt(user.role)) return null;
  const members = await prisma.projectMember.findMany({
    where: { userId: user.id },
    select: { projectId: true },
  });
  return members.map((m) => m.projectId);
}

export async function canAccessProject(
  user: ProjectAccessUser,
  projectId: string
): Promise<boolean> {
  if (isProjectScopeExempt(user.role)) return true;
  const member = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId: user.id } },
    select: { id: true },
  });
  return !!member;
}

export async function getProjectMemberRole(
  userId: string,
  projectId: string
): Promise<string | null> {
  const member = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId } },
    select: { roleInProject: true },
  });
  return member?.roleInProject ?? null;
}

/** Giám đốc được quản lý thành viên mọi dự án; PM_SITE chỉ với dự án mình là PM. */
export async function canManageProjectMembers(
  user: ProjectAccessUser,
  projectId: string
): Promise<boolean> {
  if (user.role === "DIRECTOR") return true;
  if (user.role !== "PM_SITE") return false;
  return (await getProjectMemberRole(user.id, projectId)) === "PM";
}
