"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ACCESS_DENIED_MESSAGE, requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { canAccessProject } from "@/lib/project-access";

function revalidate(projectId: string) {
  revalidatePath("/site-work");
  revalidatePath(`/projects/${projectId}`);
  revalidatePath("/");
}

const assignmentSchema = z.object({
  projectId: z.string().min(1, "Chọn dự án"),
  taskId: z.string().optional(),
  zoneId: z.string().optional(),
  assignedTo: z.string().trim().min(2, "Nhập tên người / tổ nhận việc"),
  workDate: z.string().min(1, "Chọn ngày bắt đầu"),
  endDate: z.string().optional(),
  targetQty: z.coerce.number().min(0, "Định mức không được âm").default(0),
  uom: z.string().trim().min(1).default("m"),
  note: z.string().trim().max(500).optional(),
});

export async function createWorkAssignmentAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "PM_SITE", "DESIGN"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const parsed = assignmentSchema.safeParse({
    projectId: formData.get("projectId"),
    taskId: formData.get("taskId") || undefined,
    zoneId: formData.get("zoneId") || undefined,
    assignedTo: formData.get("assignedTo"),
    workDate: formData.get("workDate"),
    endDate: formData.get("endDate") || undefined,
    targetQty: formData.get("targetQty") ?? 0,
    uom: formData.get("uom") || "m",
    note: formData.get("note") || undefined,
  });
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Dữ liệu giao việc không hợp lệ" };
  }
  const d = parsed.data;
  if (!(await canAccessProject(user, d.projectId))) {
    return { ok: false as const, error: "Bạn chưa được phân công vào dự án này." };
  }
  const workDate = new Date(d.workDate);
  const endDate = d.endDate ? new Date(d.endDate) : null;
  if (Number.isNaN(workDate.getTime()) || (endDate && Number.isNaN(endDate.getTime()))) {
    return { ok: false as const, error: "Ngày giao việc không hợp lệ" };
  }
  if (endDate && endDate < workDate) {
    return { ok: false as const, error: "Ngày kết thúc phải sau ngày bắt đầu" };
  }
  if (d.taskId) {
    const task = await prisma.projectTask.findUnique({ where: { id: d.taskId }, select: { projectId: true } });
    if (!task || task.projectId !== d.projectId) {
      return { ok: false as const, error: "Công tác WBS không thuộc dự án đã chọn" };
    }
  }
  if (d.zoneId) {
    const zone = await prisma.irrigationZone.findUnique({ where: { id: d.zoneId }, select: { projectId: true } });
    if (!zone || zone.projectId !== d.projectId) {
      return { ok: false as const, error: "Zone không thuộc dự án đã chọn" };
    }
  }
  const created = await prisma.workAssignment.create({
    data: {
      projectId: d.projectId,
      taskId: d.taskId || null,
      zoneId: d.zoneId || null,
      assignedTo: d.assignedTo,
      workDate,
      endDate,
      targetQty: d.targetQty,
      uom: d.uom,
      note: d.note || null,
      status: "PLANNED",
      createdBy: user.name,
    },
  });
  await writeAudit({
    actor: user,
    action: "WORK_ASSIGNMENT_CREATED",
    entityType: "WORK_ASSIGNMENT",
    entityId: created.id,
    projectId: d.projectId,
    summary: `${user.name} giao việc ${d.assignedTo}: ${d.targetQty} ${d.uom}, từ ${workDate.toLocaleDateString("vi-VN")}`,
    metadata: { assignedTo: d.assignedTo, targetQty: d.targetQty, uom: d.uom, projectId: d.projectId },
  });
  revalidate(d.projectId);
  return { ok: true as const };
}

export async function updateWorkAssignmentStatusAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "PM_SITE"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const parsed = z
    .object({
      id: z.string().min(1),
      status: z.enum(["PLANNED", "IN_PROGRESS", "DONE", "CANCELLED"]),
    })
    .safeParse({ id: formData.get("id"), status: formData.get("status") });
  if (!parsed.success) return { ok: false as const, error: "Trạng thái không hợp lệ" };
  const existing = await prisma.workAssignment.findUnique({ where: { id: parsed.data.id } });
  if (!existing) return { ok: false as const, error: "Không tìm thấy phiếu giao việc" };
  if (!(await canAccessProject(user, existing.projectId))) {
    return { ok: false as const, error: "Bạn chưa được phân công vào dự án này." };
  }
  await prisma.workAssignment.update({ where: { id: existing.id }, data: { status: parsed.data.status } });
  await writeAudit({
    actor: user,
    action: "WORK_ASSIGNMENT_STATUS_CHANGED",
    entityType: "WORK_ASSIGNMENT",
    entityId: existing.id,
    projectId: existing.projectId,
    summary: `${user.name} đổi trạng thái giao việc của ${existing.assignedTo}: ${existing.status} → ${parsed.data.status}`,
    metadata: { before: existing.status, after: parsed.data.status },
  });
  revalidate(existing.projectId);
  return { ok: true as const };
}

export async function deleteWorkAssignmentAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "PM_SITE"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { ok: false as const, error: "Thiếu phiếu giao việc" };
  const existing = await prisma.workAssignment.findUnique({ where: { id } });
  if (!existing) return { ok: false as const, error: "Không tìm thấy phiếu giao việc" };
  if (!(await canAccessProject(user, existing.projectId))) {
    return { ok: false as const, error: "Bạn chưa được phân công vào dự án này." };
  }
  await prisma.workAssignment.delete({ where: { id } });
  await writeAudit({
    actor: user,
    action: "WORK_ASSIGNMENT_DELETED",
    entityType: "WORK_ASSIGNMENT",
    entityId: id,
    projectId: existing.projectId,
    summary: `${user.name} xoá phiếu giao việc của ${existing.assignedTo} (${existing.targetQty} ${existing.uom})`,
  });
  revalidate(existing.projectId);
  return { ok: true as const };
}
