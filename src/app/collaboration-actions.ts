"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ACCESS_DENIED_MESSAGE, requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { canAccessProject, canManageProjectMembers } from "@/lib/project-access";
import {
  getProjectDrawerData,
  type ProjectDrawerData,
} from "@/lib/queries/erp-queries";
import { PROJECT_ROLE_LABELS, PROJECT_ROLE_OPTIONS } from "@/lib/project-roles";
import { ROLES } from "@/lib/roles";

const PROJECT_ROLES = PROJECT_ROLE_OPTIONS;

function revalidateProject(projectId: string) {
  revalidatePath("/projects");
  revalidatePath("/");
  revalidatePath(`/projects/${projectId}`);
}

type DrawerLoadResult =
  | { ok: true; data: ProjectDrawerData }
  | { ok: false; error: string };

export async function loadProjectDrawerAction(projectId: string): Promise<DrawerLoadResult> {
  const user = await requireRole(ROLES);
  if (!user) return { ok: false, error: ACCESS_DENIED_MESSAGE };
  if (!projectId) return { ok: false, error: "Thiếu dự án" };
  if (!(await canAccessProject(user, projectId))) {
    return { ok: false, error: "Bạn không có quyền xem dự án này" };
  }
  const data = await getProjectDrawerData(projectId);
  if (!data) return { ok: false, error: "Không tìm thấy dự án" };
  return { ok: true, data };
}

const assignMemberSchema = z.object({
  projectId: z.string().min(1, "Thiếu dự án"),
  userId: z.string().min(1, "Chọn kỹ sư / thành viên"),
  roleInProject: z.enum(PROJECT_ROLES),
  note: z.string().max(300, "Ghi chú tối đa 300 ký tự").optional(),
});

export async function assignProjectMemberAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "PM_SITE"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };

  const parsed = assignMemberSchema.safeParse({
    projectId: formData.get("projectId"),
    userId: formData.get("userId"),
    roleInProject: formData.get("roleInProject"),
    note: formData.get("note") || undefined,
  });
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Dữ liệu phân công không hợp lệ" };
  }
  const d = parsed.data;

  const [project, targetUser] = await Promise.all([
    prisma.project.findUnique({ where: { id: d.projectId }, select: { id: true, code: true, name: true } }),
    prisma.user.findUnique({ where: { id: d.userId }, select: { id: true, name: true, isActive: true } }),
  ]);
  if (!project) return { ok: false as const, error: "Không tìm thấy dự án" };
  if (!(await canManageProjectMembers(user, d.projectId))) {
    return { ok: false as const, error: "Chỉ Giám đốc hoặc PM được phân công vào dự án mới có quyền phân công thành viên." };
  }
  if (!targetUser || !targetUser.isActive) {
    return { ok: false as const, error: "Không tìm thấy người dùng đang hoạt động" };
  }

  const existing = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId: d.projectId, userId: d.userId } },
  });

  const member = existing
    ? await prisma.projectMember.update({
        where: { id: existing.id },
        data: { roleInProject: d.roleInProject, note: d.note?.trim() || null },
      })
    : await prisma.projectMember.create({
        data: {
          projectId: d.projectId,
          userId: d.userId,
          roleInProject: d.roleInProject,
          note: d.note?.trim() || null,
          addedBy: user.name,
        },
      });

  const roleLabel = PROJECT_ROLE_LABELS[d.roleInProject] ?? d.roleInProject;
  await writeAudit({
    actor: user,
    action: existing ? "PROJECT_MEMBER_UPDATED" : "PROJECT_MEMBER_ASSIGNED",
    entityType: "PROJECT_MEMBER",
    entityId: member.id,
    projectId: d.projectId,
    summary: `${user.name} ${existing ? "cập nhật vai trò" : "phân công"} ${targetUser.name} — ${roleLabel} tại dự án ${project.code}`,
    metadata: { userId: targetUser.id, roleInProject: d.roleInProject },
  });

  revalidateProject(d.projectId);
  return { ok: true as const };
}

export async function removeProjectMemberAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "PM_SITE"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };

  const memberId = String(formData.get("memberId") ?? "");
  if (!memberId) return { ok: false as const, error: "Thiếu thành viên cần xóa" };

  const member = await prisma.projectMember.findUnique({
    where: { id: memberId },
    include: {
      user: { select: { name: true } },
      project: { select: { id: true, code: true } },
    },
  });
  if (!member) return { ok: false as const, error: "Không tìm thấy phân công" };
  if (!(await canManageProjectMembers(user, member.project.id))) {
    return { ok: false as const, error: "Bạn không có quyền gỡ phân công của dự án này." };
  }

  await prisma.projectMember.delete({ where: { id: member.id } });
  await writeAudit({
    actor: user,
    action: "PROJECT_MEMBER_REMOVED",
    entityType: "PROJECT_MEMBER",
    entityId: member.id,
    projectId: member.project.id,
    summary: `${user.name} gỡ ${member.user.name} khỏi dự án ${member.project.code}`,
    metadata: { userId: member.userId, roleInProject: member.roleInProject },
  });

  revalidateProject(member.project.id);
  return { ok: true as const };
}

export async function addProjectCommentAction(formData: FormData) {
  const user = await requireRole(ROLES);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };

  const projectId = String(formData.get("projectId") ?? "");
  const body = String(formData.get("body") ?? "").trim();
  if (!projectId) return { ok: false as const, error: "Thiếu dự án" };
  if (body.length < 2) return { ok: false as const, error: "Nội dung bình luận tối thiểu 2 ký tự" };
  if (body.length > 2000) return { ok: false as const, error: "Bình luận tối đa 2000 ký tự" };
  if (!(await canAccessProject(user, projectId))) {
    return { ok: false as const, error: "Bạn chưa được phân công vào dự án này." };
  }

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, code: true },
  });
  if (!project) return { ok: false as const, error: "Không tìm thấy dự án" };

  const comment = await prisma.comment.create({
    data: { projectId, authorId: user.id, body },
  });
  await writeAudit({
    actor: user,
    action: "COMMENT_ADDED",
    entityType: "COMMENT",
    entityId: comment.id,
    projectId,
    summary: `${user.name} bình luận tại dự án ${project.code}`,
    metadata: { preview: body.slice(0, 120) },
  });

  revalidateProject(projectId);
  return { ok: true as const };
}

export async function deleteProjectCommentAction(formData: FormData) {
  const user = await requireRole(ROLES);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };

  const commentId = String(formData.get("commentId") ?? "");
  if (!commentId) return { ok: false as const, error: "Thiếu bình luận" };

  const comment = await prisma.comment.findUnique({
    where: { id: commentId },
    include: { project: { select: { id: true, code: true } } },
  });
  if (!comment) return { ok: false as const, error: "Không tìm thấy bình luận" };
  if (comment.authorId !== user.id && user.role !== "DIRECTOR") {
    return { ok: false as const, error: "Chỉ tác giả hoặc Giám đốc được xóa bình luận" };
  }
  if (!(await canAccessProject(user, comment.projectId))) {
    return { ok: false as const, error: "Bạn không có quyền truy cập dự án này." };
  }

  await prisma.comment.delete({ where: { id: comment.id } });
  await writeAudit({
    actor: user,
    action: "COMMENT_DELETED",
    entityType: "COMMENT",
    entityId: comment.id,
    projectId: comment.projectId,
    summary: `${user.name} xóa một bình luận tại dự án ${comment.project.code}`,
  });

  revalidateProject(comment.projectId);
  return { ok: true as const };
}

const saveViewSchema = z.object({
  name: z.string().trim().min(2, "Tên bộ lọc tối thiểu 2 ký tự").max(50, "Tên bộ lọc tối đa 50 ký tự"),
  configJson: z.string().min(2, "Thiếu cấu hình bộ lọc").max(8000, "Cấu hình bộ lọc quá lớn"),
  isShared: z.boolean().default(false),
});

export async function saveProjectViewAction(formData: FormData) {
  const user = await requireRole(ROLES);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };

  const parsed = saveViewSchema.safeParse({
    name: formData.get("name"),
    configJson: formData.get("configJson"),
    isShared: formData.get("isShared") === "on" || formData.get("isShared") === "true",
  });
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Dữ liệu bộ lọc không hợp lệ" };
  }
  const d = parsed.data;

  let config: unknown;
  try {
    config = JSON.parse(d.configJson);
  } catch {
    return { ok: false as const, error: "Cấu hình bộ lọc không hợp lệ" };
  }
  if (!config || typeof config !== "object" || Array.isArray(config)) {
    return { ok: false as const, error: "Cấu hình bộ lọc không hợp lệ" };
  }

  const duplicate = await prisma.savedView.findUnique({
    where: { userId_module_name: { userId: user.id, module: "PROJECTS", name: d.name } },
  });
  if (duplicate) {
    return { ok: false as const, error: "Bạn đã có bộ lọc cùng tên — chọn tên khác" };
  }
  const totalViews = await prisma.savedView.count({
    where: { userId: user.id, module: "PROJECTS" },
  });
  if (totalViews >= 20) {
    return { ok: false as const, error: "Mỗi mục chỉ lưu tối đa 20 bộ lọc — hãy xóa bớt bộ lọc cũ." };
  }

  const view = await prisma.savedView.create({
    data: {
      userId: user.id,
      module: "PROJECTS",
      name: d.name,
      configJson: d.configJson,
      isShared: d.isShared,
    },
  });

  await writeAudit({
    actor: user,
    action: "SAVED_VIEW_CREATED",
    entityType: "SAVED_VIEW",
    entityId: view.id,
    summary: `${user.name} lưu bộ lọc "${d.name}" cho Smart Grid Dự án${d.isShared ? " (chia sẻ)" : ""}`,
  });

  revalidatePath("/projects");
  return { ok: true as const };
}

export async function deleteProjectViewAction(formData: FormData) {
  const user = await requireRole(ROLES);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };

  const viewId = String(formData.get("viewId") ?? "");
  if (!viewId) return { ok: false as const, error: "Thiếu bộ lọc cần xóa" };

  const view = await prisma.savedView.findUnique({ where: { id: viewId } });
  if (!view || view.module !== "PROJECTS") {
    return { ok: false as const, error: "Không tìm thấy bộ lọc" };
  }
  if (view.userId !== user.id && user.role !== "DIRECTOR") {
    return { ok: false as const, error: "Chỉ người tạo hoặc Giám đốc được xóa bộ lọc" };
  }

  await prisma.savedView.delete({ where: { id: view.id } });
  await writeAudit({
    actor: user,
    action: "SAVED_VIEW_DELETED",
    entityType: "SAVED_VIEW",
    entityId: view.id,
    summary: `${user.name} xóa bộ lọc "${view.name}"`,
  });

  revalidatePath("/projects");
  return { ok: true as const };
}
