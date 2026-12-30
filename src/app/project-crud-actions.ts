"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ACCESS_DENIED_MESSAGE, requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { recalculateBoqVersionTotals } from "@/lib/boq";
import { prisma } from "@/lib/db";
import { nextDocNo } from "@/lib/doc-number";
import { notifyRoles } from "@/lib/notifications";
import { calculateEffectiveBoqQty } from "@/lib/domain/irrigation-math";
import { canAccessProject } from "@/lib/project-access";

function revalidateProjectPaths(projectId: string) {
  revalidatePath("/");
  revalidatePath("/projects");
  revalidatePath(`/projects/${projectId}`);
  revalidatePath("/site-work");
  revalidatePath("/warehouse");
}

function revalidateWide(projectId: string) {
  revalidateProjectPaths(projectId);
  revalidatePath("/qaqc");
  revalidatePath("/workforce");
  revalidatePath("/procurement");
  revalidatePath("/warranty");
}

const err = (error: string) => ({ ok: false as const, error });
const done = { ok: true as const };

// ==========================================
// PHIẾU KHẢO SÁT (SURVEY)
// ==========================================
const surveyFields = {
  surveyTemplate: z.enum(["LANDSCAPE", "AGRICULTURE"]).default("LANDSCAPE"),
  waterSource: z.enum(["CITY", "WELL", "POND", "TANK"]),
  staticPressureBar: z.coerce.number().min(0).max(100).default(0),
  flowAvailableM3h: z.coerce.number().min(0).default(0),
  powerSupply: z.enum(["1P_220V", "3P_380V", "SOLAR"]),
  cropOrLandscape: z.string().trim().optional(),
  greenAreaM2: z.coerce.number().min(0).default(0),
  hasLandscapeDrawing: z.coerce.boolean().default(false),
  controllerLocation: z.string().trim().optional(),
  tankLocation: z.string().trim().optional(),
  aestheticRequirement: z.string().trim().optional(),
  slopeDescription: z.string().trim().optional(),
  waterQuality: z.string().trim().optional(),
  filtrationRequirement: z.string().trim().optional(),
  cropType: z.string().trim().optional(),
  rowSpacingM: z.coerce.number().min(0).default(0),
  plantSpacingM: z.coerce.number().min(0).default(0),
  fertigationNeed: z.coerce.boolean().default(false),
  notes: z.string().trim().optional(),
};

function surveyFormValues(formData: FormData) {
  return {
    surveyTemplate: formData.get("surveyTemplate") || "LANDSCAPE",
    waterSource: formData.get("waterSource"),
    staticPressureBar: formData.get("staticPressureBar") ?? 0,
    flowAvailableM3h: formData.get("flowAvailableM3h") ?? 0,
    powerSupply: formData.get("powerSupply"),
    cropOrLandscape: formData.get("cropOrLandscape") || undefined,
    greenAreaM2: formData.get("greenAreaM2") ?? 0,
    hasLandscapeDrawing: formData.get("hasLandscapeDrawing") === "on" || formData.get("hasLandscapeDrawing") === "true",
    controllerLocation: formData.get("controllerLocation") || undefined,
    tankLocation: formData.get("tankLocation") || undefined,
    aestheticRequirement: formData.get("aestheticRequirement") || undefined,
    slopeDescription: formData.get("slopeDescription") || undefined,
    waterQuality: formData.get("waterQuality") || undefined,
    filtrationRequirement: formData.get("filtrationRequirement") || undefined,
    cropType: formData.get("cropType") || undefined,
    rowSpacingM: formData.get("rowSpacingM") ?? 0,
    plantSpacingM: formData.get("plantSpacingM") ?? 0,
    fertigationNeed: formData.get("fertigationNeed") === "on" || formData.get("fertigationNeed") === "true",
    notes: formData.get("notes") || undefined,
  };
}

interface SurveyDataInput {
  surveyTemplate: "LANDSCAPE" | "AGRICULTURE";
  waterSource: "CITY" | "WELL" | "POND" | "TANK";
  staticPressureBar: number;
  flowAvailableM3h: number;
  powerSupply: "1P_220V" | "3P_380V" | "SOLAR";
  cropOrLandscape?: string;
  greenAreaM2: number;
  hasLandscapeDrawing: boolean;
  controllerLocation?: string;
  tankLocation?: string;
  aestheticRequirement?: string;
  slopeDescription?: string;
  waterQuality?: string;
  filtrationRequirement?: string;
  cropType?: string;
  rowSpacingM: number;
  plantSpacingM: number;
  fertigationNeed: boolean;
  notes?: string;
}

function surveyDataPayload(d: SurveyDataInput) {
  return {
    surveyTemplate: d.surveyTemplate,
    waterSource: d.waterSource,
    staticPressureBar: d.staticPressureBar,
    flowAvailableM3h: d.flowAvailableM3h,
    powerSupply: d.powerSupply,
    cropOrLandscape: d.cropOrLandscape || null,
    greenAreaM2: d.greenAreaM2,
    hasLandscapeDrawing: d.hasLandscapeDrawing,
    controllerLocation: d.controllerLocation || null,
    tankLocation: d.tankLocation || null,
    aestheticRequirement: d.aestheticRequirement || null,
    slopeDescription: d.slopeDescription || null,
    waterQuality: d.waterQuality || null,
    filtrationRequirement: d.filtrationRequirement || null,
    cropType: d.cropType || null,
    rowSpacingM: d.rowSpacingM,
    plantSpacingM: d.plantSpacingM,
    fertigationNeed: d.fertigationNeed,
    notes: d.notes || null,
  };
}

export async function createSurveyAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "DESIGN", "PM_SITE"]);
  if (!user) return err(ACCESS_DENIED_MESSAGE);
  const parsed = z
    .object({ projectId: z.string().min(1), ...surveyFields })
    .safeParse({ projectId: formData.get("projectId"), ...surveyFormValues(formData) });
  if (!parsed.success) return err(parsed.error.issues[0]?.message ?? "Dữ liệu khảo sát không hợp lệ");
  const d = parsed.data;
  if (!(await canAccessProject(user, d.projectId))) return err("Bạn chưa được phân công vào dự án này.");

  const survey = await prisma.$transaction(async (tx) => {
    const surveyNo = await nextDocNo(tx, "SUR");
    const created = await tx.siteSurvey.create({
      data: {
        projectId: d.projectId,
        surveyNo,
        ...surveyDataPayload(d),
      },
    });
    await writeAudit(
      {
        actor: user,
        action: "SURVEY_CREATED",
        entityType: "SITE_SURVEY",
        entityId: created.id,
        projectId: d.projectId,
        summary: `${user.name} tạo phiếu khảo sát ${surveyNo} (${d.waterSource}, ${d.staticPressureBar} bar, ${d.flowAvailableM3h} m³/h)`,
        metadata: { surveyNo, waterSource: d.waterSource },
      },
      tx
    );
    return created;
  });
  revalidateProjectPaths(d.projectId);
  return { ok: true, id: survey.id };
}

export async function updateSurveyAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "DESIGN", "PM_SITE"]);
  if (!user) return err(ACCESS_DENIED_MESSAGE);
  const parsed = z
    .object({ id: z.string().min(1, "Thiếu phiếu khảo sát"), ...surveyFields })
    .safeParse({ id: formData.get("id"), ...surveyFormValues(formData) });
  if (!parsed.success) return err(parsed.error.issues[0]?.message ?? "Dữ liệu khảo sát không hợp lệ");
  const d = parsed.data;
  const existing = await prisma.siteSurvey.findUnique({ where: { id: d.id } });
  if (!existing) return err("Không tìm thấy phiếu khảo sát");
  if (!(await canAccessProject(user, existing.projectId))) return err("Bạn chưa được phân công vào dự án này.");

  await prisma.siteSurvey.update({
    where: { id: existing.id },
    data: surveyDataPayload(d),
  });
  await writeAudit({
    actor: user,
    action: "SURVEY_UPDATED",
    entityType: "SITE_SURVEY",
    entityId: existing.id,
    projectId: existing.projectId,
    summary: `${user.name} cập nhật phiếu khảo sát ${existing.surveyNo}`,
    metadata: { surveyNo: existing.surveyNo, waterSource: d.waterSource },
  });
  revalidateProjectPaths(existing.projectId);
  return done;
}

export async function deleteSurveyAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "DESIGN", "PM_SITE"]);
  if (!user) return err(ACCESS_DENIED_MESSAGE);
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return err("Thiếu phiếu khảo sát cần xoá");
  const existing = await prisma.siteSurvey.findUnique({ where: { id } });
  if (!existing) return err("Không tìm thấy phiếu khảo sát");
  if (!(await canAccessProject(user, existing.projectId))) return err("Bạn chưa được phân công vào dự án này.");

  await prisma.siteSurvey.delete({ where: { id } });
  await writeAudit({
    actor: user,
    action: "SURVEY_DELETED",
    entityType: "SITE_SURVEY",
    entityId: id,
    projectId: existing.projectId,
    summary: `${user.name} xoá phiếu khảo sát ${existing.surveyNo}`,
    metadata: { surveyNo: existing.surveyNo },
  });
  revalidateProjectPaths(existing.projectId);
  return done;
}

// ==========================================
// ZONE TƯỚI
// ==========================================
const zoneUpdateSchema = z.object({
  id: z.string().min(1, "Thiếu Zone cần sửa"),
  zoneCode: z.string().trim().min(1, "Nhập mã Zone").max(30),
  zoneName: z.string().trim().min(2, "Nhập tên Zone"),
  areaM2: z.coerce.number().min(0).default(0),
  emitterType: z.string().min(1),
  designFlowM3h: z.coerce.number().min(0).default(0),
  workingPressureBar: z.coerce.number().min(0).default(2),
  valveSize: z.string().trim().optional(),
  controllerStationNo: z.coerce.number().int().optional(),
  scheduleNote: z.string().trim().optional(),
});

export async function updateZoneAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "DESIGN", "PM_SITE"]);
  if (!user) return err(ACCESS_DENIED_MESSAGE);
  const parsed = zoneUpdateSchema.safeParse({
    id: formData.get("id"),
    zoneCode: formData.get("zoneCode"),
    zoneName: formData.get("zoneName"),
    areaM2: formData.get("areaM2") ?? 0,
    emitterType: formData.get("emitterType"),
    designFlowM3h: formData.get("designFlowM3h") ?? 0,
    workingPressureBar: formData.get("workingPressureBar") ?? 2,
    valveSize: formData.get("valveSize") || undefined,
    controllerStationNo: formData.get("controllerStationNo") || undefined,
    scheduleNote: formData.get("scheduleNote") || undefined,
  });
  if (!parsed.success) return err(parsed.error.issues[0]?.message ?? "Dữ liệu Zone không hợp lệ");
  const d = parsed.data;
  const existing = await prisma.irrigationZone.findUnique({ where: { id: d.id } });
  if (!existing) return err("Không tìm thấy Zone");
  if (!(await canAccessProject(user, existing.projectId))) return err("Bạn chưa được phân công vào dự án này.");
  try {
    await prisma.irrigationZone.update({
      where: { id: existing.id },
      data: {
        zoneCode: d.zoneCode.toUpperCase(),
        zoneName: d.zoneName,
        areaM2: d.areaM2,
        emitterType: d.emitterType,
        designFlowM3h: d.designFlowM3h,
        workingPressureBar: d.workingPressureBar,
        valveSize: d.valveSize || null,
        controllerStationNo: d.controllerStationNo || null,
        scheduleNote: d.scheduleNote || null,
      },
    });
  } catch {
    return err("Mã Zone đã tồn tại trong dự án này");
  }
  await writeAudit({
    actor: user,
    action: "ZONE_UPDATED",
    entityType: "IRRIGATION_ZONE",
    entityId: existing.id,
    projectId: existing.projectId,
    summary: `${user.name} cập nhật Zone ${d.zoneCode.toUpperCase()} — ${d.zoneName}`,
    metadata: { before: { zoneCode: existing.zoneCode, zoneName: existing.zoneName }, after: { zoneCode: d.zoneCode.toUpperCase(), zoneName: d.zoneName } },
  });
  revalidateProjectPaths(existing.projectId);
  return done;
}

export async function deleteZoneAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "DESIGN", "PM_SITE"]);
  if (!user) return err(ACCESS_DENIED_MESSAGE);
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return err("Thiếu Zone cần xoá");
  const existing = await prisma.irrigationZone.findUnique({ where: { id } });
  if (!existing) return err("Không tìm thấy Zone");
  if (!(await canAccessProject(user, existing.projectId))) return err("Bạn chưa được phân công vào dự án này.");

  const [boqLines, tasks, workLogs, qaqcForms, mrLines, voLines] = await Promise.all([
    prisma.boqLine.count({ where: { zoneId: id } }),
    prisma.projectTask.count({ where: { zoneId: id } }),
    prisma.dailyWorkLog.count({ where: { zoneId: id } }),
    prisma.qaqcForm.count({ where: { zoneId: id } }),
    prisma.materialRequestLine.count({ where: { zoneId: id } }),
    prisma.variationOrderLine.count({ where: { zoneId: id } }),
  ]);
  if (boqLines + tasks + workLogs + qaqcForms + mrLines + voLines > 0) {
    return err("Zone đã được sử dụng trong BOQ / công việc / nhật ký / QA-QC nên không thể xoá.");
  }
  await prisma.irrigationZone.delete({ where: { id } });
  await writeAudit({
    actor: user,
    action: "ZONE_DELETED",
    entityType: "IRRIGATION_ZONE",
    entityId: id,
    projectId: existing.projectId,
    summary: `${user.name} xoá Zone ${existing.zoneCode} — ${existing.zoneName}`,
    metadata: { zoneCode: existing.zoneCode, zoneName: existing.zoneName },
  });
  revalidateProjectPaths(existing.projectId);
  return done;
}

// ==========================================
// BOQ LINE
// ==========================================
const boqLineUpdateSchema = z.object({
  id: z.string().min(1, "Thiếu dòng BOQ cần sửa"),
  qty: z.coerce.number().positive("Số lượng phải > 0"),
  wastagePct: z.coerce.number().min(0).max(50, "Hao hụt tối đa 50%").default(0),
  unitSellPrice: z.coerce.number().min(0, "Đơn giá bán không được âm"),
  zoneId: z.string().optional(),
});

export async function updateBoqLineAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "DESIGN", "PM_SITE"]);
  if (!user) return err(ACCESS_DENIED_MESSAGE);
  const parsed = boqLineUpdateSchema.safeParse({
    id: formData.get("id"),
    qty: formData.get("qty"),
    wastagePct: formData.get("wastagePct") ?? 0,
    unitSellPrice: formData.get("unitSellPrice"),
    zoneId: formData.get("zoneId") || undefined,
  });
  if (!parsed.success) return err(parsed.error.issues[0]?.message ?? "Dữ liệu dòng BOQ không hợp lệ");
  const d = parsed.data;
  const line = await prisma.boqLine.findUnique({
    where: { id: d.id },
    include: { boqVersion: { select: { projectId: true, id: true, status: true, versionNo: true } } },
  });
  if (!line) return err("Không tìm thấy dòng BOQ");
  const projectId = line.boqVersion.projectId;
  if (!(await canAccessProject(user, projectId))) return err("Bạn chưa được phân công vào dự án này.");
  if (line.boqVersion.status === "APPROVED" || line.boqVersion.status === "SUBMITTED") {
    return err(
      `BOQ v${line.boqVersion.versionNo} đang ${line.boqVersion.status === "APPROVED" ? "được duyệt và khóa" : "chờ duyệt"} — không sửa trực tiếp; hãy import BOQ phiên bản mới để điều chỉnh.`
    );
  }
  if (d.zoneId) {
    const zone = await prisma.irrigationZone.findUnique({ where: { id: d.zoneId } });
    if (!zone || zone.projectId !== projectId) return err("Zone không thuộc dự án này");
  }

  const wastageRatio = d.wastagePct / 100;
  const effectiveQty = calculateEffectiveBoqQty(d.qty, wastageRatio);
  const lineCost = effectiveQty * line.unitCost;
  const lineTotal = effectiveQty * d.unitSellPrice;

  await prisma.$transaction(async (tx) => {
    await tx.boqLine.update({
      where: { id: line.id },
      data: {
        qty: d.qty,
        wastagePct: wastageRatio,
        effectiveQty,
        unitSellPrice: d.unitSellPrice,
        lineCost,
        lineTotal,
        zoneId: d.zoneId || null,
      },
    });
    await recalculateBoqVersionTotals(tx, line.boqVersionId);
  });

  await writeAudit({
    actor: user,
    action: "BOQ_LINE_UPDATED",
    entityType: "BOQ_LINE",
    entityId: line.id,
    projectId,
    summary: `${user.name} sửa dòng BOQ: SL ${line.qty} → ${d.qty}, hao hụt ${Math.round(line.wastagePct * 100)}% → ${d.wastagePct}%, giá bán ${Math.round(line.unitSellPrice).toLocaleString("vi-VN")} → ${Math.round(d.unitSellPrice).toLocaleString("vi-VN")} đ`,
    metadata: {
      before: { qty: line.qty, wastagePct: line.wastagePct, unitSellPrice: line.unitSellPrice },
      after: { qty: d.qty, wastagePct: wastageRatio, unitSellPrice: d.unitSellPrice },
    },
  });
  revalidateProjectPaths(projectId);
  return done;
}

export async function deleteBoqLineAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "DESIGN", "PM_SITE"]);
  if (!user) return err(ACCESS_DENIED_MESSAGE);
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return err("Thiếu dòng BOQ cần xoá");
  const line = await prisma.boqLine.findUnique({
    where: { id },
    include: { boqVersion: { select: { projectId: true, status: true, versionNo: true } } },
  });
  if (!line) return err("Không tìm thấy dòng BOQ");
  const projectId = line.boqVersion.projectId;
  if (!(await canAccessProject(user, projectId))) return err("Bạn chưa được phân công vào dự án này.");
  if (line.boqVersion.status === "APPROVED" || line.boqVersion.status === "SUBMITTED") {
    return err(
      `BOQ v${line.boqVersion.versionNo} đang ${line.boqVersion.status === "APPROVED" ? "được duyệt và khóa" : "chờ duyệt"} — không thể xoá dòng.`
    );
  }

  const voLinks = await prisma.variationOrderLine.count({ where: { targetBoqLineId: id } });
  if (voLinks > 0) return err("Dòng BOQ đang được tham chiếu bởi phát sinh VO nên không thể xoá.");

  await prisma.$transaction(async (tx) => {
    await tx.boqLine.delete({ where: { id } });
    await recalculateBoqVersionTotals(tx, line.boqVersionId);
  });
  await writeAudit({
    actor: user,
    action: "BOQ_LINE_DELETED",
    entityType: "BOQ_LINE",
    entityId: id,
    projectId,
    summary: `${user.name} xoá dòng BOQ (${line.qty} × ${line.uom}, bán ${Math.round(line.lineTotal).toLocaleString("vi-VN")} đ)`,
    metadata: { boqVersionId: line.boqVersionId, qty: line.qty, lineTotal: line.lineTotal },
  });
  revalidateProjectPaths(projectId);
  return done;
}

// ==========================================
// PHIÊN BẢN BOQ — TRÌNH DUYỆT / DUYỆT / TỪ CHỐI / KHÓA
// ==========================================
export async function submitBoqVersionAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "DESIGN", "PM_SITE"]);
  if (!user) return err(ACCESS_DENIED_MESSAGE);
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return err("Thiếu phiên bản BOQ");
  const version = await prisma.boqVersion.findUnique({ where: { id } });
  if (!version) return err("Không tìm thấy phiên bản BOQ");
  if (!(await canAccessProject(user, version.projectId))) return err("Bạn chưa được phân công vào dự án này.");
  if (version.status === "APPROVED") return err("Phiên bản BOQ này đã được duyệt.");
  if (version.status === "SUBMITTED") return err("Phiên bản BOQ này đang chờ duyệt.");

  await prisma.boqVersion.update({
    where: { id: version.id },
    data: { status: "SUBMITTED", approvedBy: null, approvedAt: null },
  });
  await writeAudit({
    actor: user,
    action: "BOQ_SUBMITTED",
    entityType: "BOQ_VERSION",
    entityId: version.id,
    projectId: version.projectId,
    summary: `${user.name} trình duyệt BOQ v${version.versionNo} — ${version.title} (tổng bán ${Math.round(version.totalSellAfterTax).toLocaleString("vi-VN")} đ)`,
    metadata: { versionNo: version.versionNo, totalSellAfterTax: version.totalSellAfterTax, totalCost: version.totalCost },
  });
  await notifyRoles(["DIRECTOR"], {
    title: `BOQ v${version.versionNo} chờ duyệt`,
    message: `${user.name} trình duyệt BOQ "${version.title}" — tổng bán ${Math.round(version.totalSellAfterTax).toLocaleString("vi-VN")} đ.`,
    link: `/projects/${version.projectId}`,
    level: "WARNING",
  });
  revalidateProjectPaths(version.projectId);
  return done;
}

export async function approveBoqVersionAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR"]);
  if (!user) return err(ACCESS_DENIED_MESSAGE);
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return err("Thiếu phiên bản BOQ");
  const version = await prisma.boqVersion.findUnique({ where: { id } });
  if (!version) return err("Không tìm thấy phiên bản BOQ");
  if (version.status !== "SUBMITTED") {
    return err("Chỉ duyệt được phiên bản BOQ đang ở trạng thái chờ duyệt (SUBMITTED).");
  }
  try {
    await prisma.$transaction(async (tx) => {
      const claimed = await tx.boqVersion.updateMany({
        where: { id: version.id, status: "SUBMITTED" },
        data: { status: "APPROVED", approvedBy: user.name, approvedAt: new Date() },
      });
      if (claimed.count !== 1) throw new Error("Phiên bản BOQ đã được xử lý");
      await tx.boqVersion.updateMany({
        where: { projectId: version.projectId, id: { not: version.id }, status: "APPROVED" },
        data: { status: "SUPERSEDED" },
      });
      // Hợp đồng của dự án chuyển sang tham chiếu phiên bản BOQ được duyệt mới nhất
      await tx.contract.updateMany({
        where: { projectId: version.projectId },
        data: { approvedBoqVersionId: version.id },
      });
      await writeAudit(
        {
          actor: user,
          action: "BOQ_APPROVED",
          entityType: "BOQ_VERSION",
          entityId: version.id,
          projectId: version.projectId,
          summary: `${user.name} duyệt & khóa BOQ v${version.versionNo} — ${version.title} (tổng bán ${Math.round(version.totalSellAfterTax).toLocaleString("vi-VN")} đ)`,
          metadata: { versionNo: version.versionNo, totalSellAfterTax: version.totalSellAfterTax, totalCost: version.totalCost },
        },
        tx
      );
    });
  } catch (error) {
    return err(error instanceof Error ? error.message : "Không duyệt được BOQ");
  }
  await notifyRoles(["PM_SITE", "DESIGN", "ACCOUNTING"], {
    title: `BOQ v${version.versionNo} đã được duyệt`,
    message: `Giám đốc đã duyệt & khóa BOQ "${version.title}" — các chỉnh sửa BOQ trực tiếp bị khóa.`,
    link: `/projects/${version.projectId}`,
    level: "SUCCESS",
  });
  revalidateProjectPaths(version.projectId);
  return done;
}

export async function rejectBoqVersionAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR"]);
  if (!user) return err(ACCESS_DENIED_MESSAGE);
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return err("Thiếu phiên bản BOQ");
  const version = await prisma.boqVersion.findUnique({ where: { id } });
  if (!version) return err("Không tìm thấy phiên bản BOQ");
  if (version.status !== "SUBMITTED") return err("Chỉ từ chối được BOQ đang chờ duyệt.");
  await prisma.boqVersion.update({
    where: { id: version.id },
    data: { status: "REJECTED", approvedBy: null, approvedAt: null },
  });
  await writeAudit({
    actor: user,
    action: "BOQ_REJECTED",
    entityType: "BOQ_VERSION",
    entityId: version.id,
    projectId: version.projectId,
    summary: `${user.name} từ chối BOQ v${version.versionNo} — ${version.title}`,
    metadata: { versionNo: version.versionNo },
  });
  revalidateProjectPaths(version.projectId);
  return done;
}

// ==========================================
// HỢP ĐỒNG
// ==========================================
export async function updateContractAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "SALES"]);
  if (!user) return err(ACCESS_DENIED_MESSAGE);
  const parsed = z
    .object({
      id: z.string().min(1, "Thiếu hợp đồng cần sửa"),
      originalValue: z.coerce.number().positive("Giá trị hợp đồng phải > 0"),
      retentionPct: z.coerce.number().min(0).max(20),
      warrantyMonths: z.coerce.number().int().min(0).max(60),
    })
    .safeParse({
      id: formData.get("id"),
      originalValue: formData.get("originalValue"),
      retentionPct: formData.get("retentionPct"),
      warrantyMonths: formData.get("warrantyMonths"),
    });
  if (!parsed.success) return err(parsed.error.issues[0]?.message ?? "Dữ liệu hợp đồng không hợp lệ");
  const d = parsed.data;
  const contract = await prisma.contract.findUnique({
    where: { id: d.id },
    include: {
      variationOrders: { where: { status: "APPROVED" } },
      milestones: true,
    },
  });
  if (!contract) return err("Không tìm thấy hợp đồng");
  if (!(await canAccessProject(user, contract.projectId))) return err("Bạn chưa được phân công vào dự án này.");

  const approvedVoDelta = contract.variationOrders.reduce((s, v) => s + v.sellDelta, 0);
  const newCurrent = d.originalValue + approvedVoDelta;
  const oldOriginal = contract.originalValue;
  const ratio = oldOriginal > 0 ? d.originalValue / oldOriginal : 1;

  await prisma.$transaction(async (tx) => {
    await tx.contract.update({
      where: { id: contract.id },
      data: {
        originalValue: d.originalValue,
        currentValue: newCurrent,
        retentionPct: d.retentionPct / 100,
        warrantyMonths: d.warrantyMonths,
      },
    });
    // Cập nhật lại số tiền các mốc chưa thu theo tỷ lệ % × giá trị HĐ mới
    for (const m of contract.milestones) {
      if (m.status === "PAID" || m.status === "INVOICED") continue;
      const nextAmount = Math.round((newCurrent * m.percentage) / 100);
      if (Math.abs(nextAmount - m.amount) > 0.5) {
        await tx.paymentMilestone.update({
          where: { id: m.id },
          data: { amount: nextAmount },
        });
      }
    }
    // Điều chỉnh trần ngân sách theo tỷ lệ giá trị HĐ (giữ nguyên phần điều chỉnh VO)
    if (Math.abs(ratio - 1) > 0.0001) {
      const budgets = await tx.projectBudget.findMany({ where: { projectId: contract.projectId } });
      for (const b of budgets) {
        const nextBaseline = Math.round(b.baselineAmount * ratio);
        const nextCap = Math.max(0, Math.round(nextBaseline + b.voAdjustedAmount));
        await tx.projectBudget.update({
          where: { id: b.id },
          data: { baselineAmount: nextBaseline, currentCapAmount: nextCap },
        });
      }
    }
  });
  await writeAudit({
    actor: user,
    action: "CONTRACT_UPDATED",
    entityType: "CONTRACT",
    entityId: contract.id,
    projectId: contract.projectId,
    summary: `${user.name} cập nhật hợp đồng ${contract.contractNo}: giá gốc ${Math.round(contract.originalValue).toLocaleString("vi-VN")} → ${Math.round(d.originalValue).toLocaleString("vi-VN")} đ, bảo hành ${d.retentionPct}%/${d.warrantyMonths} tháng`,
    metadata: {
      before: { originalValue: contract.originalValue, retentionPct: contract.retentionPct, warrantyMonths: contract.warrantyMonths },
      after: { originalValue: d.originalValue, retentionPct: d.retentionPct / 100, warrantyMonths: d.warrantyMonths },
    },
  });
  revalidateWide(contract.projectId);
  return done;
}

export async function deleteContractAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR"]);
  if (!user) return err(ACCESS_DENIED_MESSAGE);
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return err("Thiếu hợp đồng cần xoá");
  const contract = await prisma.contract.findUnique({ where: { id } });
  if (!contract) return err("Không tìm thấy hợp đồng");
  const [ipcs, warranties] = await Promise.all([
    prisma.invoiceIpc.count({ where: { contractId: id } }),
    prisma.warrantyRecord.count({ where: { contractId: id } }),
  ]);
  if (ipcs > 0 || warranties > 0) {
    return err("Hợp đồng đã phát sinh IPC/thu tiền hoặc hồ sơ bảo hành nên không thể xoá.");
  }
  await prisma.contract.delete({ where: { id } });
  await writeAudit({
    actor: user,
    action: "CONTRACT_DELETED",
    entityType: "CONTRACT",
    entityId: id,
    projectId: contract.projectId,
    summary: `${user.name} xoá hợp đồng ${contract.contractNo}`,
    metadata: { contractNo: contract.contractNo, originalValue: contract.originalValue },
  });
  revalidateWide(contract.projectId);
  return done;
}

// ==========================================
// MỐC THANH TOÁN
// ==========================================
export async function updateMilestoneAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "SALES", "ACCOUNTING"]);
  if (!user) return err(ACCESS_DENIED_MESSAGE);
  const parsed = z
    .object({
      id: z.string().min(1, "Thiếu mốc cần sửa"),
      milestoneName: z.string().trim().min(2, "Nhập tên mốc thanh toán"),
      amount: z.coerce.number().positive("Số tiền mốc phải > 0"),
      dueDate: z.string().optional(),
    })
    .safeParse({
      id: formData.get("id"),
      milestoneName: formData.get("milestoneName"),
      amount: formData.get("amount"),
      dueDate: formData.get("dueDate") || undefined,
    });
  if (!parsed.success) return err(parsed.error.issues[0]?.message ?? "Dữ liệu mốc thanh toán không hợp lệ");
  const d = parsed.data;
  const milestone = await prisma.paymentMilestone.findUnique({
    where: { id: d.id },
    include: {
      contract: {
        select: {
          projectId: true,
          currentValue: true,
          milestones: { select: { id: true, amount: true } },
        },
      },
      invoicesIpc: true,
    },
  });
  if (!milestone) return err("Không tìm thấy mốc thanh toán");
  if (!(await canAccessProject(user, milestone.contract.projectId))) return err("Bạn chưa được phân công vào dự án này.");
  if (milestone.status === "PAID" || milestone.status === "INVOICED" || milestone.invoicesIpc.length > 0) {
    return err("Mốc đã xuất IPC / thu tiền không thể sửa.");
  }
  const otherMilestonesTotal = milestone.contract.milestones
    .filter((m) => m.id !== milestone.id)
    .reduce((s, m) => s + m.amount, 0);
  if (otherMilestonesTotal + d.amount > milestone.contract.currentValue + 1) {
    const remaining = Math.max(0, milestone.contract.currentValue - otherMilestonesTotal);
    return err(
      `Tổng giá trị các mốc vượt giá trị hợp đồng hiện hành (${Math.round(milestone.contract.currentValue).toLocaleString("vi-VN")} đ) — mốc này tối đa ${Math.round(remaining).toLocaleString("vi-VN")} đ`
    );
  }
  let dueDate: Date | null = milestone.dueDate;
  if (d.dueDate) {
    const parsedDate = new Date(d.dueDate);
    if (Number.isNaN(parsedDate.getTime())) return err("Hạn thanh toán không hợp lệ");
    dueDate = parsedDate;
  }

  await prisma.paymentMilestone.update({
    where: { id: milestone.id },
    data: { milestoneName: d.milestoneName, amount: d.amount, dueDate },
  });
  await writeAudit({
    actor: user,
    action: "PAYMENT_MILESTONE_UPDATED",
    entityType: "PAYMENT_MILESTONE",
    entityId: milestone.id,
    projectId: milestone.contract.projectId,
    summary: `${user.name} sửa mốc "${milestone.milestoneName}" → "${d.milestoneName}" (${Math.round(milestone.amount).toLocaleString("vi-VN")} → ${Math.round(d.amount).toLocaleString("vi-VN")} đ)`,
    metadata: { before: { milestoneName: milestone.milestoneName, amount: milestone.amount }, after: { milestoneName: d.milestoneName, amount: d.amount } },
  });
  revalidateProjectPaths(milestone.contract.projectId);
  return done;
}

export async function deleteMilestoneAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "SALES", "ACCOUNTING"]);
  if (!user) return err(ACCESS_DENIED_MESSAGE);
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return err("Thiếu mốc cần xoá");
  const milestone = await prisma.paymentMilestone.findUnique({
    where: { id },
    include: { contract: { select: { projectId: true } }, invoicesIpc: true },
  });
  if (!milestone) return err("Không tìm thấy mốc thanh toán");
  if (!(await canAccessProject(user, milestone.contract.projectId))) return err("Bạn chưa được phân công vào dự án này.");
  if (milestone.status === "PAID" || milestone.status === "INVOICED" || milestone.invoicesIpc.length > 0) {
    return err("Mốc đã xuất IPC / thu tiền không thể xoá.");
  }
  await prisma.paymentMilestone.delete({ where: { id } });
  await writeAudit({
    actor: user,
    action: "PAYMENT_MILESTONE_DELETED",
    entityType: "PAYMENT_MILESTONE",
    entityId: id,
    projectId: milestone.contract.projectId,
    summary: `${user.name} xoá mốc "${milestone.milestoneName}" (${Math.round(milestone.amount).toLocaleString("vi-VN")} đ)`,
    metadata: { milestoneName: milestone.milestoneName, amount: milestone.amount },
  });
  revalidateProjectPaths(milestone.contract.projectId);
  return done;
}

// ==========================================
// PHÁT SINH VO — DUYỆT / TỪ CHỐI / SỬA / XOÁ
// ==========================================
export async function approveVariationOrderAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR"]);
  if (!user) return err(ACCESS_DENIED_MESSAGE);
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return err("Thiếu VO cần duyệt");
  const vo = await prisma.variationOrder.findUnique({
    where: { id },
    include: { contract: { select: { contractNo: true, projectId: true } } },
  });
  if (!vo) return err("Không tìm thấy VO");
  if (vo.status !== "SUBMITTED") return err("Chỉ duyệt được VO đang chờ duyệt (SUBMITTED).");

  await prisma.$transaction(async (tx) => {
    const claimed = await tx.variationOrder.updateMany({
      where: { id: vo.id, status: "SUBMITTED" },
      data: { status: "APPROVED", approvedAt: new Date() },
    });
    if (claimed.count !== 1) throw new Error("VO đã được xử lý");

    await tx.contract.update({
      where: { id: vo.contractId },
      data: { currentValue: { increment: vo.sellDelta } },
    });
    const matBudget = await tx.projectBudget.findFirst({
      where: { projectId: vo.projectId, costCategory: "MATERIAL" },
    });
    if (matBudget) {
      await tx.projectBudget.update({
        where: { id: matBudget.id },
        data: {
          voAdjustedAmount: { increment: vo.costDelta },
          currentCapAmount: { increment: vo.costDelta },
        },
      });
    }
    await writeAudit(
      {
        actor: user,
        action: "VARIATION_ORDER_APPROVED",
        entityType: "VARIATION_ORDER",
        entityId: vo.id,
        projectId: vo.projectId,
        summary: `${user.name} duyệt VO ${vo.voNo}: +${Math.round(vo.sellDelta).toLocaleString("vi-VN")} đ vào HĐ ${vo.contract.contractNo}, nới trần vật tư ${Math.round(vo.costDelta).toLocaleString("vi-VN")} đ`,
        metadata: { voNo: vo.voNo, sellDelta: vo.sellDelta, costDelta: vo.costDelta, daysExtension: vo.daysExtension },
      },
      tx
    );
  });
  revalidateProjectPaths(vo.projectId);
  return done;
}

export async function rejectVariationOrderAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR"]);
  if (!user) return err(ACCESS_DENIED_MESSAGE);
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return err("Thiếu VO cần từ chối");
  const vo = await prisma.variationOrder.findUnique({ where: { id } });
  if (!vo) return err("Không tìm thấy VO");
  if (vo.status !== "SUBMITTED") return err("Chỉ từ chối được VO đang chờ duyệt (SUBMITTED).");
  await prisma.variationOrder.update({ where: { id: vo.id }, data: { status: "REJECTED", approvedAt: null } });
  await writeAudit({
    actor: user,
    action: "VARIATION_ORDER_REJECTED",
    entityType: "VARIATION_ORDER",
    entityId: vo.id,
    projectId: vo.projectId,
    summary: `${user.name} từ chối VO ${vo.voNo}: ${vo.description}`,
    metadata: { voNo: vo.voNo, sellDelta: vo.sellDelta, costDelta: vo.costDelta },
  });
  revalidateProjectPaths(vo.projectId);
  return done;
}

export async function updateVariationOrderAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "SALES", "DESIGN", "PM_SITE"]);
  if (!user) return err(ACCESS_DENIED_MESSAGE);
  const parsed = z
    .object({
      id: z.string().min(1, "Thiếu VO cần sửa"),
      reason: z.enum(["CLIENT_CHANGE", "SITE_CONDITION", "TECH_ADJUSTMENT"]),
      description: z.string().trim().min(3, "Nhập mô tả nội dung phát sinh"),
      costDelta: z.coerce.number(),
      sellDelta: z.coerce.number(),
      daysExtension: z.coerce.number().int().min(0).default(0),
    })
    .safeParse({
      id: formData.get("id"),
      reason: formData.get("reason"),
      description: formData.get("description"),
      costDelta: formData.get("costDelta"),
      sellDelta: formData.get("sellDelta"),
      daysExtension: formData.get("daysExtension") ?? 0,
    });
  if (!parsed.success) return err(parsed.error.issues[0]?.message ?? "Dữ liệu VO không hợp lệ");
  const d = parsed.data;
  const vo = await prisma.variationOrder.findUnique({ where: { id: d.id } });
  if (!vo) return err("Không tìm thấy VO");
  if (!(await canAccessProject(user, vo.projectId))) return err("Bạn chưa được phân công vào dự án này.");
  if (vo.status === "APPROVED") return err("VO đã duyệt không thể sửa — hãy tạo VO điều chỉnh mới.");
  await prisma.variationOrder.update({
    where: { id: vo.id },
    data: {
      reason: d.reason,
      description: d.description,
      costDelta: d.costDelta,
      sellDelta: d.sellDelta,
      daysExtension: d.daysExtension,
      status: "SUBMITTED",
      approvedAt: null,
    },
  });
  await writeAudit({
    actor: user,
    action: "VARIATION_ORDER_UPDATED",
    entityType: "VARIATION_ORDER",
    entityId: vo.id,
    projectId: vo.projectId,
    summary: `${user.name} sửa VO ${vo.voNo} (chờ duyệt lại): ${d.description}`,
    metadata: { voNo: vo.voNo, before: { sellDelta: vo.sellDelta, costDelta: vo.costDelta }, after: { sellDelta: d.sellDelta, costDelta: d.costDelta } },
  });
  revalidateProjectPaths(vo.projectId);
  return done;
}

export async function deleteVariationOrderAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "SALES", "DESIGN", "PM_SITE"]);
  if (!user) return err(ACCESS_DENIED_MESSAGE);
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return err("Thiếu VO cần xoá");
  const vo = await prisma.variationOrder.findUnique({ where: { id } });
  if (!vo) return err("Không tìm thấy VO");
  if (!(await canAccessProject(user, vo.projectId))) return err("Bạn chưa được phân công vào dự án này.");
  if (vo.status === "APPROVED") return err("VO đã duyệt không thể xoá — hãy tạo VO điều chỉnh mới.");
  await prisma.variationOrder.delete({ where: { id } });
  await writeAudit({
    actor: user,
    action: "VARIATION_ORDER_DELETED",
    entityType: "VARIATION_ORDER",
    entityId: id,
    projectId: vo.projectId,
    summary: `${user.name} xoá VO ${vo.voNo}: ${vo.description}`,
    metadata: { voNo: vo.voNo, sellDelta: vo.sellDelta },
  });
  revalidateProjectPaths(vo.projectId);
  return done;
}

// ==========================================
// WBS — ĐẦU VIỆC TIẾN ĐỘ
// ==========================================
export async function updateProjectTaskAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "DESIGN", "PM_SITE"]);
  if (!user) return err(ACCESS_DENIED_MESSAGE);
  const parsed = z
    .object({
      id: z.string().min(1, "Thiếu đầu việc cần sửa"),
      phaseCode: z.string().min(1),
      title: z.string().trim().min(2, "Nhập tên đầu việc"),
      targetQty: z.coerce.number().positive("Khối lượng mục tiêu > 0"),
      uom: z.string().min(1),
      zoneId: z.string().optional(),
    })
    .safeParse({
      id: formData.get("id"),
      phaseCode: formData.get("phaseCode"),
      title: formData.get("title"),
      targetQty: formData.get("targetQty"),
      uom: formData.get("uom"),
      zoneId: formData.get("zoneId") || undefined,
    });
  if (!parsed.success) return err(parsed.error.issues[0]?.message ?? "Dữ liệu đầu việc không hợp lệ");
  const d = parsed.data;
  const task = await prisma.projectTask.findUnique({ where: { id: d.id } });
  if (!task) return err("Không tìm thấy đầu việc");
  if (!(await canAccessProject(user, task.projectId))) return err("Bạn chưa được phân công vào dự án này.");
  if (d.zoneId) {
    const zone = await prisma.irrigationZone.findUnique({ where: { id: d.zoneId } });
    if (!zone || zone.projectId !== task.projectId) return err("Zone không thuộc dự án này");
  }
  const progressPct = d.targetQty > 0 ? Math.min(100, Math.round((task.completedQty / d.targetQty) * 1000) / 10) : 0;
  const status = progressPct >= 100 ? "DONE" : task.completedQty > 0 ? "IN_PROGRESS" : "NOT_STARTED";
  await prisma.projectTask.update({
    where: { id: task.id },
    data: {
      phaseCode: d.phaseCode,
      title: d.title,
      targetQty: d.targetQty,
      uom: d.uom,
      zoneId: d.zoneId || null,
      progressPct,
      status,
    },
  });
  await writeAudit({
    actor: user,
    action: "PROJECT_TASK_UPDATED",
    entityType: "PROJECT_TASK",
    entityId: task.id,
    projectId: task.projectId,
    summary: `${user.name} sửa đầu việc WBS "${task.title}" → "${d.title}" (mục tiêu ${d.targetQty} ${d.uom})`,
    metadata: { before: { title: task.title, targetQty: task.targetQty, uom: task.uom }, after: { title: d.title, targetQty: d.targetQty, uom: d.uom } },
  });
  revalidateProjectPaths(task.projectId);
  return done;
}

export async function deleteProjectTaskAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "DESIGN", "PM_SITE"]);
  if (!user) return err(ACCESS_DENIED_MESSAGE);
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return err("Thiếu đầu việc cần xoá");
  const task = await prisma.projectTask.findUnique({ where: { id } });
  if (!task) return err("Không tìm thấy đầu việc");
  if (!(await canAccessProject(user, task.projectId))) return err("Bạn chưa được phân công vào dự án này.");
  const logs = await prisma.dailyWorkLog.count({ where: { taskId: id } });
  if (logs > 0) return err("Đầu việc đã có nhật ký công tác (DSR) gắn vào nên không thể xoá.");
  const children = await prisma.projectTask.count({ where: { parentTaskId: id } });
  if (children > 0) return err("Đầu việc đang có đầu việc con — xoá đầu việc con trước.");
  await prisma.projectTask.delete({ where: { id } });
  await writeAudit({
    actor: user,
    action: "PROJECT_TASK_DELETED",
    entityType: "PROJECT_TASK",
    entityId: id,
    projectId: task.projectId,
    summary: `${user.name} xoá đầu việc WBS "${task.title}"`,
    metadata: { title: task.title, phaseCode: task.phaseCode },
  });
  revalidateProjectPaths(task.projectId);
  return done;
}

// ==========================================
// GIAO KHOÁN THẦU PHỤ
// ==========================================
export async function updateSubcontractOrderAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "PM_SITE"]);
  if (!user) return err(ACCESS_DENIED_MESSAGE);
  const parsed = z
    .object({
      id: z.string().min(1, "Thiếu giao khoán cần sửa"),
      scopeDescription: z.string().trim().min(3, "Nhập phạm vi công việc"),
      pricingMode: z.enum(["UNIT_RATE", "LUMP_SUM"]),
      contractAmount: z.coerce.number().positive("Giá trị khoán phải > 0"),
    })
    .safeParse({
      id: formData.get("id"),
      scopeDescription: formData.get("scopeDescription"),
      pricingMode: formData.get("pricingMode"),
      contractAmount: formData.get("contractAmount"),
    });
  if (!parsed.success) return err(parsed.error.issues[0]?.message ?? "Dữ liệu giao khoán không hợp lệ");
  const d = parsed.data;
  const order = await prisma.subcontractOrder.findUnique({ where: { id: d.id } });
  if (!order) return err("Không tìm thấy đơn giao khoán");
  if (!(await canAccessProject(user, order.projectId))) return err("Bạn chưa được phân công vào dự án này.");
  await prisma.subcontractOrder.update({
    where: { id: order.id },
    data: { scopeDescription: d.scopeDescription, pricingMode: d.pricingMode, contractAmount: d.contractAmount },
  });
  await writeAudit({
    actor: user,
    action: "SUBCONTRACT_ORDER_UPDATED",
    entityType: "SUBCONTRACT_ORDER",
    entityId: order.id,
    projectId: order.projectId,
    summary: `${user.name} sửa giao khoán ${order.orderNo}: ${d.scopeDescription} (${Math.round(d.contractAmount).toLocaleString("vi-VN")} đ)`,
    metadata: { before: { scopeDescription: order.scopeDescription, contractAmount: order.contractAmount }, after: { scopeDescription: d.scopeDescription, contractAmount: d.contractAmount } },
  });
  revalidateProjectPaths(order.projectId);
  revalidatePath("/workforce");
  return done;
}

export async function deleteSubcontractOrderAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "PM_SITE"]);
  if (!user) return err(ACCESS_DENIED_MESSAGE);
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return err("Thiếu đơn giao khoán cần xoá");
  const order = await prisma.subcontractOrder.findUnique({ where: { id } });
  if (!order) return err("Không tìm thấy đơn giao khoán");
  if (!(await canAccessProject(user, order.projectId))) return err("Bạn chưa được phân công vào dự án này.");
  const progressCount = await prisma.subcontractProgress.count({ where: { subcontractOrderId: id } });
  if (progressCount > 0) return err("Giao khoán đã có đợt nghiệm thu nên không thể xoá.");
  await prisma.subcontractOrder.delete({ where: { id } });
  await writeAudit({
    actor: user,
    action: "SUBCONTRACT_ORDER_DELETED",
    entityType: "SUBCONTRACT_ORDER",
    entityId: id,
    projectId: order.projectId,
    summary: `${user.name} xoá giao khoán ${order.orderNo}`,
    metadata: { orderNo: order.orderNo, contractAmount: order.contractAmount },
  });
  revalidateProjectPaths(order.projectId);
  revalidatePath("/workforce");
  return done;
}

// ==========================================
// HUỶ GIAO DỊCH TÀI CHÍNH (đảo bút toán)
// ==========================================
export async function voidMilestoneCollectionAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR"]);
  if (!user) return err(ACCESS_DENIED_MESSAGE);
  const id = String(formData.get("milestoneId") ?? "").trim();
  if (!id) return err("Thiếu mốc thanh toán");
  const milestone = await prisma.paymentMilestone.findUnique({
    where: { id },
    include: {
      invoicesIpc: true,
      contract: { select: { projectId: true, contractNo: true } },
    },
  });
  if (!milestone) return err("Không tìm thấy mốc thanh toán");
  if (!(await canAccessProject(user, milestone.contract.projectId))) {
    return err("Bạn chưa được phân công vào dự án này.");
  }
  if (milestone.status !== "PAID" || milestone.invoicesIpc.length === 0) {
    return err("Mốc chưa thu tiền hoặc không có phiếu IPC để huỷ.");
  }
  const ipcNos = milestone.invoicesIpc.map((i) => i.ipcNo);
  try {
    await prisma.$transaction(async (tx) => {
      const claimed = await tx.paymentMilestone.updateMany({
        where: { id: milestone.id, status: "PAID" },
        data: { status: "PENDING" },
      });
      if (claimed.count !== 1) throw new Error("Mốc vừa được xử lý bởi giao dịch khác");
      for (const ipc of milestone.invoicesIpc) {
        await tx.payment.deleteMany({
          where: {
            projectId: milestone.contract.projectId,
            referenceDocNo: ipc.ipcNo,
            direction: "INBOUND_AR",
          },
        });
        await tx.invoiceIpc.delete({ where: { id: ipc.id } });
      }
      await writeAudit(
        {
          actor: user,
          action: "MILESTONE_COLLECTION_VOIDED",
          entityType: "PAYMENT_MILESTONE",
          entityId: milestone.id,
          projectId: milestone.contract.projectId,
          summary: `${user.name} huỷ thu tiền mốc "${milestone.milestoneName}" (HĐ ${milestone.contract.contractNo}) — hoàn về PENDING, xoá IPC ${ipcNos.join(", ")} và phiếu thu tương ứng`,
          metadata: {
            milestoneId: milestone.id,
            milestoneName: milestone.milestoneName,
            amount: milestone.amount,
            invoices: ipcNos,
          },
        },
        tx
      );
    });
  } catch (error) {
    return err(error instanceof Error ? error.message : "Không huỷ được giao dịch thu tiền");
  }
  revalidateProjectPaths(milestone.contract.projectId);
  return done;
}

export async function deleteSubcontractProgressAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "ACCOUNTING"]);
  if (!user) return err(ACCESS_DENIED_MESSAGE);
  const progressId = String(formData.get("progressId") ?? "").trim();
  if (!progressId) return err("Thiếu đợt nghiệm thu cần xoá");
  const progress = await prisma.subcontractProgress.findUnique({
    where: { id: progressId },
    include: { subcontractOrder: { select: { projectId: true, orderNo: true } } },
  });
  if (!progress) return err("Không tìm thấy đợt nghiệm thu");
  if (!(await canAccessProject(user, progress.subcontractOrder.projectId))) {
    return err("Bạn chưa được phân công vào dự án này.");
  }
  const { paymentId } = progress;
  await prisma.$transaction(async (tx) => {
    await tx.subcontractProgress.delete({ where: { id: progress.id } });
    if (paymentId) {
      await tx.payment.deleteMany({ where: { id: paymentId, projectId: progress.subcontractOrder.projectId } });
    }
    await writeAudit(
      {
        actor: user,
        action: "SUBCONTRACT_PROGRESS_DELETED",
        entityType: "SUBCONTRACT_PROGRESS",
        entityId: progress.id,
        projectId: progress.subcontractOrder.projectId,
        summary: `${user.name} huỷ đợt nghiệm thu ${progress.periodNo} của giao khoán ${progress.subcontractOrder.orderNo} (${Math.round(progress.certifiedAmount).toLocaleString("vi-VN")} đ, đã trả ${Math.round(progress.netPayableAmount).toLocaleString("vi-VN")} đ)`,
        metadata: {
          orderNo: progress.subcontractOrder.orderNo,
          periodNo: progress.periodNo,
          certifiedAmount: progress.certifiedAmount,
          netPayableAmount: progress.netPayableAmount,
          paymentId: paymentId ?? null,
        },
      },
      tx
    );
  });
  revalidateProjectPaths(progress.subcontractOrder.projectId);
  revalidatePath("/workforce");
  return done;
}
