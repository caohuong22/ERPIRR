"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ACCESS_DENIED_MESSAGE, requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { canAccessProject } from "@/lib/project-access";
import { isSafeUploadPath } from "@/lib/storage";
import { ensureWarrantyFromHandover } from "@/lib/warranty-auto";

function revalidateQaqc(projectId: string) {
  revalidatePath("/qaqc");
  revalidatePath("/");
  revalidatePath("/projects");
  revalidatePath(`/projects/${projectId}`);
}

const qaqcUpdateSchema = z.object({
  id: z.string().min(1, "Thiếu biên bản cần sửa"),
  title: z.string().trim().min(3, "Nhập tiêu đề biên bản"),
  zoneId: z.string().optional(),
  testPressureBar: z.coerce.number().min(0).max(100).optional(),
  durationMinutes: z.coerce.number().min(0).optional(),
  result: z.enum(["ĐẠT", "KHÔNG ĐẠT"]).optional(),
  measuredFlowM3h: z.coerce.number().min(0).optional(),
  controllerProgram: z.string().trim().optional(),
  coverageCheck: z.string().trim().optional(),
  specItem: z.string().trim().optional(),
  specBrand: z.string().trim().optional(),
  supplierName: z.string().trim().optional(),
  coCqDoc: z.string().trim().optional(),
  lotRef: z.string().trim().optional(),
  inspectedQty: z.string().trim().optional(),
  hiddenWork: z.string().trim().optional(),
  elevationSpec: z.string().trim().optional(),
  asBuiltDocs: z.string().trim().optional(),
  omGuide: z.string().trim().optional(),
  signedByClientName: z.string().trim().optional(),
  attachmentsJson: z.string().optional(),
});

export async function updateQaqcFormAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "PM_SITE", "DESIGN"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };

  const parsed = qaqcUpdateSchema.safeParse({
    id: formData.get("id"),
    title: formData.get("title"),
    zoneId: formData.get("zoneId") || undefined,
    testPressureBar: formData.get("testPressureBar") || undefined,
    durationMinutes: formData.get("durationMinutes") || undefined,
    result: formData.get("result") || undefined,
    measuredFlowM3h: formData.get("measuredFlowM3h") || undefined,
    controllerProgram: formData.get("controllerProgram") || undefined,
    coverageCheck: formData.get("coverageCheck") || undefined,
    specItem: formData.get("specItem") || undefined,
    specBrand: formData.get("specBrand") || undefined,
    supplierName: formData.get("supplierName") || undefined,
    coCqDoc: formData.get("coCqDoc") || undefined,
    lotRef: formData.get("lotRef") || undefined,
    inspectedQty: formData.get("inspectedQty") || undefined,
    hiddenWork: formData.get("hiddenWork") || undefined,
    elevationSpec: formData.get("elevationSpec") || undefined,
    asBuiltDocs: formData.get("asBuiltDocs") || undefined,
    omGuide: formData.get("omGuide") || undefined,
    signedByClientName: formData.get("signedByClientName") || undefined,
    attachmentsJson: formData.get("attachmentsJson") || undefined,
  });
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Dữ liệu biên bản không hợp lệ" };
  }
  const d = parsed.data;
  const existing = await prisma.qaqcForm.findUnique({ where: { id: d.id } });
  if (!existing) return { ok: false as const, error: "Không tìm thấy biên bản QA/QC" };
  if (!(await canAccessProject(user, existing.projectId))) {
    return { ok: false as const, error: "Bạn chưa được phân công vào dự án này." };
  }
  if (d.zoneId) {
    const zone = await prisma.irrigationZone.findUnique({ where: { id: d.zoneId } });
    if (!zone || zone.projectId !== existing.projectId) {
      return { ok: false as const, error: "Zone không thuộc dự án của biên bản" };
    }
  }

  const nextPayload: Record<string, unknown> = {};
  if (existing.formType === "PRESSURE_TEST") {
    if (d.testPressureBar !== undefined) nextPayload.testPressureBar = d.testPressureBar;
    if (d.durationMinutes !== undefined) nextPayload.durationMinutes = d.durationMinutes;
    if (d.result) nextPayload.result = d.result;
  } else if (existing.formType === "COMMISSIONING") {
    if (d.measuredFlowM3h !== undefined) nextPayload.measuredFlowM3h = d.measuredFlowM3h;
    if (d.controllerProgram) nextPayload.controllerProgram = d.controllerProgram;
    if (d.coverageCheck) nextPayload.coverageCheck = d.coverageCheck;
  } else if (existing.formType === "SUBMITTAL") {
    if (d.specItem) nextPayload.specItem = d.specItem;
    if (d.specBrand) nextPayload.specBrand = d.specBrand;
    if (d.supplierName) nextPayload.supplierName = d.supplierName;
    if (d.coCqDoc) nextPayload.coCqDoc = d.coCqDoc;
    if (d.result) nextPayload.result = d.result;
  } else if (existing.formType === "MIR") {
    if (d.lotRef) nextPayload.lotRef = d.lotRef;
    if (d.inspectedQty) nextPayload.inspectedQty = d.inspectedQty;
    if (d.result) nextPayload.result = d.result;
  } else if (existing.formType === "WIR") {
    if (d.hiddenWork) nextPayload.hiddenWork = d.hiddenWork;
    if (d.elevationSpec) nextPayload.elevationSpec = d.elevationSpec;
    if (d.result) nextPayload.result = d.result;
  } else if (existing.formType === "HANDOVER") {
    if (d.asBuiltDocs) nextPayload.asBuiltDocs = d.asBuiltDocs;
    if (d.omGuide) nextPayload.omGuide = d.omGuide;
    if (d.result) nextPayload.result = d.result;
  }
  const formPayloadJson = Object.keys(nextPayload).length > 0 ? JSON.stringify(nextPayload) : null;

  const signedName = d.signedByClientName?.trim() || null;
  const nextStatus =
    d.result === "KHÔNG ĐẠT"
      ? "REJECTED_REWORK"
      : signedName
        ? "APPROVED"
        : "SUBMITTED";
  let attachmentsJson: string | undefined;
  if (d.attachmentsJson !== undefined) {
    try {
      const parsedAttachments: unknown = JSON.parse(d.attachmentsJson);
      if (!Array.isArray(parsedAttachments)) throw new Error("invalid");
      attachmentsJson = JSON.stringify(
        parsedAttachments.filter((p): p is string => typeof p === "string" && isSafeUploadPath(p))
      );
    } catch {
      return { ok: false as const, error: "Danh sách tệp đính kèm không hợp lệ" };
    }
  }

  const approvedAt = signedName ? (existing.signedAt ?? new Date()) : null;
  await prisma.qaqcForm.update({
    where: { id: existing.id },
    data: {
      title: d.title,
      zoneId: d.zoneId || null,
      formPayloadJson,
      ...(attachmentsJson !== undefined ? { attachmentsJson } : {}),
      signedByClientName: signedName,
      signedAt: approvedAt,
      status: nextStatus,
    },
  });
  if (existing.formType === "HANDOVER" && nextStatus === "APPROVED") {
    await ensureWarrantyFromHandover(prisma, {
      formId: existing.id,
      formNo: existing.formNo,
      projectId: existing.projectId,
      actor: user,
      approvedAt: approvedAt ?? undefined,
    });
  }

  await writeAudit({
    actor: user,
    action: "QAQC_FORM_UPDATED",
    entityType: "QAQC_FORM",
    entityId: existing.id,
    projectId: existing.projectId,
    summary: `${user.name} cập nhật biên bản ${existing.formNo} — ${d.title}${signedName ? ` (khách ký: ${signedName})` : ""}`,
    metadata: {
      formNo: existing.formNo,
      before: { title: existing.title, status: existing.status, signedByClientName: existing.signedByClientName },
      after: { title: d.title, signedByClientName: signedName },
    },
  });
  revalidateQaqc(existing.projectId);
  return { ok: true as const };
}

export async function approveQaqcFormAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "PM_SITE", "DESIGN"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const parsed = z
    .object({
      id: z.string().min(1),
      signedByClientName: z.string().trim().max(120).optional(),
    })
    .safeParse({
      id: formData.get("id"),
      signedByClientName: formData.get("signedByClientName") || undefined,
    });
  if (!parsed.success) return { ok: false as const, error: "Dữ liệu duyệt biên bản không hợp lệ" };
  const existing = await prisma.qaqcForm.findUnique({ where: { id: parsed.data.id } });
  if (!existing) return { ok: false as const, error: "Không tìm thấy biên bản QA/QC" };
  if (!(await canAccessProject(user, existing.projectId))) {
    return { ok: false as const, error: "Bạn chưa được phân công vào dự án này." };
  }
  if (existing.status === "REJECTED_REWORK") {
    return { ok: false as const, error: "Biên bản bị từ chối yêu cầu làm lại — cần sửa trước khi duyệt." };
  }
  const approvedAt = new Date();
  await prisma.qaqcForm.update({
    where: { id: existing.id },
    data: {
      status: "APPROVED",
      signedByClientName: parsed.data.signedByClientName || existing.signedByClientName || user.name,
      signedAt: existing.signedAt ?? approvedAt,
    },
  });
  let warrantyNo: string | null = null;
  if (existing.formType === "HANDOVER") {
    warrantyNo = await ensureWarrantyFromHandover(prisma, {
      formId: existing.id,
      formNo: existing.formNo,
      projectId: existing.projectId,
      actor: user,
      approvedAt,
    });
  }
  await writeAudit({
    actor: user,
    action: "QAQC_FORM_APPROVED",
    entityType: "QAQC_FORM",
    entityId: existing.id,
    projectId: existing.projectId,
    summary: `${user.name} duyệt biên bản ${existing.formNo}${warrantyNo ? ` — tự kích hoạt bảo hành HĐ ${warrantyNo}` : ""}`,
    metadata: { formNo: existing.formNo, formType: existing.formType, warrantyContractNo: warrantyNo },
  });
  revalidateQaqc(existing.projectId);
  return { ok: true as const, message: warrantyNo ? `Đã duyệt và kích hoạt bảo hành HĐ ${warrantyNo}` : "Đã duyệt biên bản" };
}

export async function deleteQaqcFormAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "PM_SITE", "DESIGN"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { ok: false as const, error: "Thiếu biên bản cần xoá" };
  const existing = await prisma.qaqcForm.findUnique({ where: { id } });
  if (!existing) return { ok: false as const, error: "Không tìm thấy biên bản QA/QC" };
  if (!(await canAccessProject(user, existing.projectId))) {
    return { ok: false as const, error: "Bạn chưa được phân công vào dự án này." };
  }
  await prisma.qaqcForm.delete({ where: { id } });
  await writeAudit({
    actor: user,
    action: "QAQC_FORM_DELETED",
    entityType: "QAQC_FORM",
    entityId: id,
    projectId: existing.projectId,
    summary: `${user.name} xoá biên bản ${existing.formNo} — ${existing.title}`,
    metadata: { formNo: existing.formNo, formType: existing.formType, title: existing.title },
  });
  revalidateQaqc(existing.projectId);
  return { ok: true as const };
}
