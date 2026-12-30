"use server";

import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ACCESS_DENIED_MESSAGE, requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { computeProjectBoqAllowance } from "@/lib/boq";
import { getAveragePurchaseCosts } from "@/lib/costing";
import { prisma } from "@/lib/db";
import { nextDocNo } from "@/lib/doc-number";
import { notifyRoles } from "@/lib/notifications";
import { canAccessProject, getProjectMemberRole } from "@/lib/project-access";
import { isSafeUploadPath } from "@/lib/storage";
import { ensureWarrantyFromHandover } from "@/lib/warranty-auto";
import {
  calculateLaborDayCost,
  convertToBaseQty,
} from "@/lib/domain/irrigation-math";

const createProjectSchema = z.object({
  name: z.string().min(3, "Tên dự án tối thiểu 3 ký tự"),
  customerId: z.string().min(1, "Vui lòng chọn khách hàng"),
  segment: z.enum(["LANDSCAPE", "AGRICULTURE"]),
  siteAddress: z.string().optional(),
  provinceCode: z.coerce.number().int().positive("Vui lòng chọn Tỉnh/Thành phố"),
  communeCode: z.coerce.number().int().positive("Vui lòng chọn Xã/Phường/Đặc khu"),
  addressDetail: z.string().optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  siteRadiusM: z.coerce.number().min(0).max(50_000).default(500),
  totalAreaM2: z.coerce.number().min(0).default(0),
  pmName: z.string().optional(),
});

export async function createProjectAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "SALES"]);
  if (!user) {
    return { ok: false, error: ACCESS_DENIED_MESSAGE };
  }

  const parsed = createProjectSchema.safeParse({
    name: formData.get("name"),
    customerId: formData.get("customerId"),
    segment: formData.get("segment"),
    siteAddress: formData.get("siteAddress"),
    provinceCode: formData.get("provinceCode"),
    communeCode: formData.get("communeCode"),
    addressDetail: formData.get("addressDetail"),
    lat: formData.get("lat") || undefined,
    lng: formData.get("lng") || undefined,
    siteRadiusM: formData.get("siteRadiusM") || undefined,
    totalAreaM2: formData.get("totalAreaM2"),
    pmName: formData.get("pmName"),
  });

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ" };
  }

  const [province, commune, customer] = await Promise.all([
    prisma.province.findUnique({ where: { code: parsed.data.provinceCode } }),
    prisma.commune.findUnique({ where: { code: parsed.data.communeCode } }),
    prisma.customer.findUnique({ where: { id: parsed.data.customerId } }),
  ]);
  if (!customer) return { ok: false, error: "Khách hàng / chủ đầu tư không tồn tại" };
  if (!province) return { ok: false, error: "Tỉnh/Thành phố không tồn tại" };
  if (!commune || commune.provinceCode !== province.code) {
    return { ok: false, error: "Xã/Phường không thuộc Tỉnh/Thành phố đã chọn" };
  }

  const yy = String(new Date().getFullYear()).slice(-2);

  await prisma.$transaction(async (tx) => {
    const code = await nextDocNo(tx, `${province.shortCode}-${yy}`, {
      includeYear: false,
      padStart: 3,
      key: `PRJ-${province.shortCode}-${yy}`,
    });

    const created = await tx.project.create({
      data: {
        code,
        name: parsed.data.name,
        customerId: parsed.data.customerId,
        segment: parsed.data.segment,
        status: "SURVEYING",
        siteAddress: parsed.data.siteAddress || null,
        provinceCode: province.code,
        communeCode: commune.code,
        addressDetail: parsed.data.addressDetail || null,
        lat: parsed.data.lat ?? null,
        lng: parsed.data.lng ?? null,
        siteRadiusM: parsed.data.siteRadiusM,
        totalAreaM2: parsed.data.totalAreaM2,
        pmName: parsed.data.pmName || null,
      },
    });

    // Người tạo dự án được phân công mặc định vào ProjectMember
    await tx.projectMember.create({
      data: {
        projectId: created.id,
        userId: user.id,
        roleInProject: user.role === "SALES" ? "SALES" : "PM",
        note: "Người tạo dự án",
        addedBy: user.name,
      },
    });

    await writeAudit(
      {
        actor: user,
        action: "PROJECT_CREATED",
        entityType: "PROJECT",
        entityId: created.id,
        projectId: created.id,
        summary: `${user.name} tạo dự án ${code} — ${created.name} (${province.name})`,
        metadata: {
          code,
          segment: created.segment,
          province: province.name,
          commune: commune.name,
        },
      },
      tx
    );
  });

  revalidatePath("/");
  revalidatePath("/projects");
  return { ok: true };
}

const PROJECT_STATUSES = [
  "LEAD",
  "SURVEYING",
  "QUOTING",
  "SIGNED",
  "EXECUTING",
  "COMMISSIONING",
  "HANDED_OVER",
  "WARRANTY",
  "CLOSED",
  "CANCELLED",
] as const;

const updateProjectSchema = createProjectSchema.extend({
  id: z.string().min(1, "Thiếu thông tin dự án cần sửa"),
  status: z.enum(PROJECT_STATUSES),
  designEngineerName: z.string().trim().optional(),
  startDate: z.string().optional(),
  targetEndDate: z.string().optional(),
});

function parseDateField(value: string | undefined): Date | null | "INVALID" {
  const text = (value ?? "").trim();
  if (!text) return null;
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? "INVALID" : date;
}

export async function updateProjectAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "SALES", "PM_SITE"]);
  if (!user) {
    return { ok: false, error: ACCESS_DENIED_MESSAGE };
  }

  const parsed = updateProjectSchema.safeParse({
    id: formData.get("id"),
    name: formData.get("name"),
    customerId: formData.get("customerId"),
    segment: formData.get("segment"),
    status: formData.get("status"),
    siteAddress: formData.get("siteAddress"),
    provinceCode: formData.get("provinceCode"),
    communeCode: formData.get("communeCode"),
    addressDetail: formData.get("addressDetail"),
    lat: formData.get("lat") || undefined,
    lng: formData.get("lng") || undefined,
    siteRadiusM: formData.get("siteRadiusM") || undefined,
    totalAreaM2: formData.get("totalAreaM2") || 0,
    pmName: formData.get("pmName") || undefined,
    designEngineerName: formData.get("designEngineerName") || undefined,
    startDate: formData.get("startDate") || undefined,
    targetEndDate: formData.get("targetEndDate") || undefined,
  });

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ" };
  }

  const d = parsed.data;

  // Phân quyền theo dự án: DIRECTOR/SALES sửa mọi dự án; PM_SITE chỉ sửa dự án mình giữ vai trò PM
  if (user.role === "PM_SITE") {
    const memberRole = await getProjectMemberRole(user.id, d.id);
    if (memberRole !== "PM") {
      return {
        ok: false,
        error: "Chỉ Giám đốc, Kinh doanh hoặc PM phụ trách dự án được sửa thông tin dự án.",
      };
    }
  }

  const startDate = parseDateField(d.startDate);
  const targetEndDate = parseDateField(d.targetEndDate);
  if (startDate === "INVALID") return { ok: false, error: "Ngày bắt đầu không hợp lệ" };
  if (targetEndDate === "INVALID") {
    return { ok: false, error: "Ngày hoàn thành mục tiêu không hợp lệ" };
  }
  if (startDate && targetEndDate && targetEndDate < startDate) {
    return { ok: false, error: "Ngày hoàn thành mục tiêu phải sau ngày bắt đầu" };
  }

  const existing = await prisma.project.findUnique({ where: { id: d.id } });
  if (!existing) {
    return { ok: false, error: "Không tìm thấy dự án" };
  }

  const [province, commune, customer] = await Promise.all([
    prisma.province.findUnique({ where: { code: d.provinceCode } }),
    prisma.commune.findUnique({ where: { code: d.communeCode } }),
    prisma.customer.findUnique({ where: { id: d.customerId } }),
  ]);
  if (!province) return { ok: false, error: "Tỉnh/Thành phố không tồn tại" };
  if (!commune || commune.provinceCode !== province.code) {
    return { ok: false, error: "Xã/Phường không thuộc Tỉnh/Thành phố đã chọn" };
  }
  if (!customer) return { ok: false, error: "Khách hàng không tồn tại" };

  const newData = {
    name: d.name.trim(),
    customerId: customer.id,
    segment: d.segment,
    status: d.status,
    siteAddress: d.siteAddress?.trim() || null,
    provinceCode: province.code,
    communeCode: commune.code,
    addressDetail: d.addressDetail?.trim() || null,
    lat: d.lat ?? null,
    lng: d.lng ?? null,
    siteRadiusM: d.siteRadiusM,
    totalAreaM2: d.totalAreaM2,
    pmName: d.pmName?.trim() || null,
    designEngineerName: d.designEngineerName?.trim() || null,
    startDate,
    targetEndDate,
  };

  const snapshot = (p: typeof existing) => ({
    name: p.name,
    customerId: p.customerId,
    segment: p.segment,
    status: p.status,
    siteAddress: p.siteAddress,
    provinceCode: p.provinceCode,
    communeCode: p.communeCode,
    addressDetail: p.addressDetail,
    lat: p.lat,
    lng: p.lng,
    siteRadiusM: p.siteRadiusM,
    totalAreaM2: p.totalAreaM2,
    pmName: p.pmName,
    designEngineerName: p.designEngineerName,
    startDate: p.startDate ? p.startDate.toISOString() : null,
    targetEndDate: p.targetEndDate ? p.targetEndDate.toISOString() : null,
  });

  await prisma.$transaction(async (tx) => {
    const updated = await tx.project.update({ where: { id: d.id }, data: newData });
    await writeAudit(
      {
        actor: user,
        action: "PROJECT_UPDATED",
        entityType: "PROJECT",
        entityId: updated.id,
        projectId: updated.id,
        summary: `${user.name} cập nhật thông tin dự án ${updated.code} — ${updated.name}`,
        metadata: { code: updated.code, before: snapshot(existing), after: snapshot(updated) },
      },
      tx
    );
  });

  revalidatePath("/");
  revalidatePath("/projects");
  revalidatePath(`/projects/${d.id}`);
  return { ok: true };
}

const workLogInputSchema = z.object({
  taskId: z.string().optional(),
  zoneId: z.string().optional(),
  workItemId: z.string().optional(),
  workTitle: z.string().trim().min(2, "Nhập nội dung công tác"),
  qtyDoneToday: z.coerce.number().positive("Khối lượng phải > 0"),
  uom: z.string().min(1),
  workStatus: z.enum(["IN_PROGRESS", "READY_FOR_WIR", "BLOCKED"]),
  notes: z.string().optional(),
});

const workerLineSchema = z.object({
  workerId: z.string().min(1, "Chọn nhân công"),
  shift: z.enum(["FULL_DAY", "MORNING", "AFTERNOON"]),
  workUnits: z.coerce.number().min(0.5).max(1),
  overtimeHours: z.coerce.number().min(0).max(12).default(0),
  siteAllowanceAmount: z.coerce.number().min(0).default(0),
  note: z.string().optional(),
});

const createDsrSchema = z.object({
  projectId: z.string().min(1),
  reportDate: z.string().min(1),
  weatherAm: z.enum(["SUNNY", "CLOUDY", "RAIN"]),
  weatherPm: z.enum(["SUNNY", "CLOUDY", "RAIN"]),
  workLogsJson: z.string().min(2, "Thêm ít nhất 1 dòng công tác"),
  workersJson: z.string().min(2, "Thêm ít nhất 1 dòng chấm công"),
  expenseCategory: z
    .enum(["EQUIPMENT_RENTAL", "LOCAL_PURCHASE", "FUEL", "TRAVEL", "SITE_OVERHEAD"])
    .optional(),
  expenseAmount: z.coerce.number().min(0).default(0),
  expenseDescription: z.string().optional(),
  issuesBlockers: z.string().optional(),
  idempotencyKey: z.string().max(120).optional(),
  photosJson: z.string().optional(),
  photosBeforeJson: z.string().optional(),
  photosAfterJson: z.string().optional(),
  originalPhotoPath: z.string().optional(),
  equipmentUsageJson: z.string().optional(),
});

function parseJsonArray(raw: string): unknown[] | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function createDailySiteReportAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "PM_SITE"]);
  if (!user) {
    return { ok: false, error: ACCESS_DENIED_MESSAGE };
  }

  const parsed = createDsrSchema.safeParse({
    projectId: formData.get("projectId"),
    reportDate: formData.get("reportDate"),
    weatherAm: formData.get("weatherAm"),
    weatherPm: formData.get("weatherPm"),
    workLogsJson: formData.get("workLogsJson"),
    workersJson: formData.get("workersJson"),
    expenseCategory: formData.get("expenseCategory") || undefined,
    expenseAmount: formData.get("expenseAmount") || 0,
    expenseDescription: formData.get("expenseDescription") || undefined,
    issuesBlockers: formData.get("issuesBlockers") || undefined,
    idempotencyKey: formData.get("idempotencyKey") || undefined,
    photosJson: formData.get("photosJson") || undefined,
    photosBeforeJson: formData.get("photosBeforeJson") || undefined,
    photosAfterJson: formData.get("photosAfterJson") || undefined,
    originalPhotoPath: formData.get("originalPhotoPath") || undefined,
    equipmentUsageJson: formData.get("equipmentUsageJson") || undefined,
  });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu báo cáo chưa hợp lệ" };
  }
  const data = parsed.data;
  if (!(await canAccessProject(user, data.projectId))) {
    return { ok: false, error: "Bạn chưa được phân công vào dự án này." };
  }

  const rawWorkLogs = parseJsonArray(data.workLogsJson);
  const rawWorkers = parseJsonArray(data.workersJson);
  const workLogsParsed = z
    .array(workLogInputSchema)
    .min(1, "Cần ít nhất 1 dòng công tác")
    .safeParse(rawWorkLogs);
  if (!workLogsParsed.success) {
    return {
      ok: false,
      error: workLogsParsed.error.issues[0]?.message ?? "Dòng công tác không hợp lệ",
    };
  }
  const workersParsed = z
    .array(workerLineSchema)
    .min(1, "Cần ít nhất 1 dòng chấm công")
    .safeParse(rawWorkers);
  if (!workersParsed.success) {
    return {
      ok: false,
      error: workersParsed.error.issues[0]?.message ?? "Dòng chấm công không hợp lệ",
    };
  }
  const workLogs = workLogsParsed.data;
  const workerLines = workersParsed.data;

  const parsedDate = new Date(data.reportDate);
  if (Number.isNaN(parsedDate.getTime())) {
    return { ok: false, error: "Ngày báo cáo không hợp lệ" };
  }

  // Khóa kỳ lương: không cho ghi nhận chấm công / DSR mới vào kỳ đã khóa
  const period = data.reportDate.slice(0, 7);
  const payrollLock = /^\d{4}-\d{2}$/.test(period)
    ? await prisma.payrollLock.findUnique({ where: { period } })
    : null;
  if (payrollLock) {
    return {
      ok: false,
      error: `Kỳ lương ${period} đã bị khóa bởi ${payrollLock.lockedBy}. Không thể ghi nhận DSR/chấm công mới trong kỳ này.`,
    };
  }

  // Ảnh hiện trường: phân loại trước / sau (vẫn gộp vào photosJson để tương thích và kiểm soát truy cập file)
  function parsePhotoPaths(raw?: string): string[] {
    if (!raw) return [];
    let parsedRaw: unknown;
    try {
      parsedRaw = JSON.parse(raw);
    } catch {
      throw new Error("Danh sách ảnh hiện trường không hợp lệ");
    }
    if (!Array.isArray(parsedRaw) || parsedRaw.some((p) => typeof p !== "string" || !isSafeUploadPath(p))) {
      throw new Error("Đường dẫn ảnh hiện trường không hợp lệ");
    }
    return parsedRaw as string[];
  }
  let photosBeforeJson: string | null = null;
  let photosAfterJson: string | null = null;
  let photosJson: string | null = null;
  try {
    const before = Array.from(new Set(parsePhotoPaths(data.photosBeforeJson)));
    const after = Array.from(new Set(parsePhotoPaths(data.photosAfterJson)));
    const legacy = Array.from(new Set(parsePhotoPaths(data.photosJson)));
    const all = Array.from(new Set([...before, ...after, ...legacy])).slice(0, 10);
    photosBeforeJson = before.length ? JSON.stringify(before.slice(0, 10)) : null;
    photosAfterJson = after.length ? JSON.stringify(after.slice(0, 10)) : null;
    photosJson = all.length ? JSON.stringify(all) : null;
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Ảnh hiện trường không hợp lệ" };
  }

  // Ca máy thi công (máy đào, máy hàn nhiệt, xe cẩu...)
  let equipmentUsageJson: string | null = null;
  if (data.equipmentUsageJson) {
    try {
      const parsedEquipment: unknown = JSON.parse(data.equipmentUsageJson);
      const equipmentSchema = z.array(
        z.object({
          name: z.string().trim().min(1).max(120),
          hours: z.coerce.number().min(0).max(24).optional(),
          qty: z.coerce.number().min(0).max(100).optional(),
          note: z.string().trim().max(200).optional(),
        })
      ).max(10);
      const validEquipment = equipmentSchema.safeParse(parsedEquipment);
      if (!validEquipment.success) {
        return { ok: false, error: "Thông tin ca máy không hợp lệ" };
      }
      equipmentUsageJson = validEquipment.data.length > 0 ? JSON.stringify(validEquipment.data) : null;
    } catch {
      return { ok: false, error: "Thông tin ca máy không hợp lệ" };
    }
  }

  const uniqueWorkerIds = Array.from(new Set(workerLines.map((line) => line.workerId)));
  const workers = await prisma.worker.findMany({ where: { id: { in: uniqueWorkerIds } } });
  const workerById = new Map(workers.map((w) => [w.id, w]));
  for (const line of workerLines) {
    if (!workerById.has(line.workerId)) {
      return { ok: false, error: "Không tìm thấy hồ sơ nhân công trong phiếu chấm công" };
    }
  }

  // Kiểm tra task / zone / work item của từng dòng công tác đều thuộc đúng dự án
  const logZoneIds = Array.from(
    new Set(workLogs.map((l) => l.zoneId).filter((v): v is string => Boolean(v)))
  );
  const logTaskIds = Array.from(
    new Set(workLogs.map((l) => l.taskId).filter((v): v is string => Boolean(v)))
  );
  const logWorkItemIds = Array.from(
    new Set(workLogs.map((l) => l.workItemId).filter((v): v is string => Boolean(v)))
  );
  const [logZones, logTasks, logWorkItems] = await Promise.all([
    logZoneIds.length
      ? prisma.irrigationZone.findMany({ where: { id: { in: logZoneIds } }, select: { id: true, projectId: true } })
      : Promise.resolve([]),
    logTaskIds.length
      ? prisma.projectTask.findMany({ where: { id: { in: logTaskIds } }, select: { id: true, projectId: true } })
      : Promise.resolve([]),
    logWorkItemIds.length
      ? prisma.workItemCatalog.findMany({ where: { id: { in: logWorkItemIds } }, select: { id: true } })
      : Promise.resolve([]),
  ]);
  const zoneProject = new Map(logZones.map((z) => [z.id, z.projectId]));
  const taskProject = new Map(logTasks.map((t) => [t.id, t.projectId]));
  const workItemIdsValid = new Set(logWorkItems.map((w) => w.id));
  for (const log of workLogs) {
    if (log.zoneId && zoneProject.get(log.zoneId) !== data.projectId) {
      return { ok: false, error: "Zone tưới không thuộc dự án đã chọn" };
    }
    if (log.taskId && taskProject.get(log.taskId) !== data.projectId) {
      return { ok: false, error: "Đầu việc WBS không thuộc dự án đã chọn" };
    }
    if (log.workItemId && !workItemIdsValid.has(log.workItemId)) {
      return { ok: false, error: "Công tác mẫu không tồn tại trong thư viện" };
    }
  }

  const autoApprove = user.role === "DIRECTOR";

  const timesheetLines = workerLines.map((line) => {
    const worker = workerById.get(line.workerId)!;
    const effectiveUnits = line.shift === "FULL_DAY" ? line.workUnits : 0.5;
    const computedLaborCost = calculateLaborDayCost({
      workerType: worker.workerType,
      monthlyBaseSalary: worker.monthlyBaseSalary,
      dailyWageRate: worker.dailyWageRate,
      workUnits: effectiveUnits,
      overtimeHours: line.overtimeHours,
      siteAllowanceAmount: line.siteAllowanceAmount,
    });
    return { ...line, worker, effectiveUnits, computedLaborCost };
  });
  const totalLaborCost = timesheetLines.reduce((s, t) => s + t.computedLaborCost, 0);

  try {
    await prisma.$transaction(async (tx) => {
      if (data.idempotencyKey) {
        const key = `DSR:${user.id}:${data.idempotencyKey}`;
        const existing = await tx.idempotencyKey.findUnique({ where: { key } });
        if (existing) return;
        await tx.idempotencyKey.create({
          data: { key, userId: user.id, scope: "DSR" },
        });
      }
      const reportNo = await nextDocNo(tx, "DSR");
      // Giám đốc tạo thì tự duyệt; vai trò khác tạo ở trạng thái SUBMITTED chờ duyệt
      // (chỉ ghi nhận tiến độ WBS / lương / chi phí vào P&L khi DSR được duyệt)
      const dsr = await tx.dailySiteReport.create({
        data: {
          reportNo,
          projectId: data.projectId,
          reportDate: parsedDate,
          weatherAm: data.weatherAm,
          weatherPm: data.weatherPm,
          totalWorkers: uniqueWorkerIds.length,
          issuesBlockers: data.issuesBlockers?.trim() || null,
          photosJson,
          photosBeforeJson,
          photosAfterJson,
          originalPhotoPath:
            data.originalPhotoPath && isSafeUploadPath(data.originalPhotoPath)
              ? data.originalPhotoPath
              : null,
          equipmentUsageJson,
          status: autoApprove ? "APPROVED" : "SUBMITTED",
          approvedBy: autoApprove ? user.name : null,
          approvedAt: autoApprove ? new Date() : null,
          createdBy: user.name,
        },
      });

      for (const log of workLogs) {
        await tx.dailyWorkLog.create({
          data: {
            dsrId: dsr.id,
            projectId: data.projectId,
            taskId: log.taskId || null,
            zoneId: log.zoneId || null,
            workItemId: log.workItemId || null,
            workTitle: log.workTitle,
            qtyDoneToday: log.qtyDoneToday,
            uom: log.uom,
            workStatus: log.workStatus,
            notes: log.notes?.trim() || null,
          },
        });

        // Chỉ cộng tiến độ WBS khi DSR được duyệt ngay (Giám đốc tạo); DSR chờ duyệt sẽ cộng khi approve
        if (autoApprove && log.taskId) {
          const task = await tx.projectTask.findUnique({ where: { id: log.taskId } });
          if (task && task.projectId === data.projectId) {
            const nextCompleted = task.completedQty + log.qtyDoneToday;
            const nextPct =
              task.targetQty > 0
                ? Math.min(100, Math.round((nextCompleted / task.targetQty) * 1000) / 10)
                : task.progressPct;
            await tx.projectTask.update({
              where: { id: task.id },
              data: {
                completedQty: nextCompleted,
                progressPct: nextPct,
                status: nextPct >= 100 ? "DONE" : "IN_PROGRESS",
              },
            });
          }
        }
      }

      await tx.laborTimesheet.createMany({
        data: timesheetLines.map((line) => ({
          dsrId: dsr.id,
          projectId: data.projectId,
          workerId: line.workerId,
          workDate: parsedDate,
          shift: line.shift,
          workUnits: line.effectiveUnits,
          overtimeHours: line.overtimeHours,
          siteAllowanceAmount: line.siteAllowanceAmount,
          computedLaborCost: line.computedLaborCost,
          assignedWorkNote: line.note?.trim() || workLogs[0]?.workTitle || null,
          approvedBy: autoApprove ? user.name : null,
        })),
      });

      if (data.expenseAmount > 0 && data.expenseCategory) {
        const expenseNo = await nextDocNo(tx, "CP");
        await tx.projectExpense.create({
          data: {
            expenseNo,
            projectId: data.projectId,
            dsrId: dsr.id,
            submittedBy: user.name,
            expenseCategory: data.expenseCategory,
            description: data.expenseDescription || `Chi phí hiện trường từ ${reportNo}`,
            amount: data.expenseAmount,
            expenseDate: parsedDate,
            status: autoApprove ? "APPROVED" : "DRAFT",
            approvedBy: autoApprove ? user.name : null,
          },
        });
      }

      await writeAudit(
        {
          actor: user,
          action: "DAILY_SITE_REPORT_CREATED",
          entityType: "DAILY_SITE_REPORT",
          entityId: dsr.id,
          projectId: data.projectId,
          summary: `${user.name} tạo nhật ký ${reportNo}: ${workLogs.length} công tác, ${timesheetLines.length} lượt chấm công (${uniqueWorkerIds.length} thợ)${autoApprove ? "" : " — chờ duyệt"}`,
          metadata: {
            reportNo,
            autoApproved: autoApprove,
            workLogCount: workLogs.length,
            workerCount: uniqueWorkerIds.length,
            timesheetCount: timesheetLines.length,
            totalLaborCost,
            expenseAmount: data.expenseAmount,
          },
        },
        tx
      );
    });
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") {
      // Yêu cầu trùng lặp (retry/offline sync) — coi như đã ghi nhận thành công
      return { ok: true };
    }
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Không lưu được báo cáo ngày",
    };
  }

  if (!autoApprove) {
    await notifyRoles(["DIRECTOR"], {
      title: "Nhật ký thi công (DSR) chờ duyệt",
      message: `${user.name} vừa gửi DSR ngày ${parsedDate.toLocaleDateString("vi-VN")} — ${workLogs.length} công tác, ${uniqueWorkerIds.length} thợ. Cần duyệt để ghi nhận tiến độ & chi phí vào P&L.`,
      link: "/site-work",
      level: "WARNING",
    });
  }

  revalidatePath("/");
  revalidatePath("/site-work");
  revalidatePath("/workforce");
  revalidatePath(`/projects/${data.projectId}`);
  return { ok: true };
}

export async function approveDailySiteReportAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "PM_SITE"]);
  if (!user) return { ok: false, error: ACCESS_DENIED_MESSAGE };
  const dsrId = String(formData.get("dsrId") ?? "");
  if (!dsrId) return { ok: false, error: "Thiếu phiếu DSR" };

  const dsr = await prisma.dailySiteReport.findUnique({
    where: { id: dsrId },
    include: { project: { select: { code: true, name: true } }, workLogs: true },
  });
  if (!dsr) return { ok: false, error: "Không tìm thấy phiếu DSR" };
  if (!(await canAccessProject(user, dsr.projectId))) {
    return { ok: false, error: "Bạn chưa được phân công vào dự án này." };
  }
  if (user.role === "PM_SITE") {
    const memberRole = await getProjectMemberRole(user.id, dsr.projectId);
    if (memberRole !== "PM") {
      return { ok: false, error: "Chỉ Giám đốc hoặc PM phụ trách dự án được duyệt nhật ký thi công." };
    }
    if (dsr.createdBy === user.name) {
      return { ok: false, error: "Không thể tự duyệt nhật ký thi công do chính mình lập — cần Giám đốc hoặc PM khác duyệt." };
    }
  }
  if (dsr.status !== "SUBMITTED") {
    return { ok: false, error: "DSR đã được duyệt hoặc không ở trạng thái chờ duyệt" };
  }

  try {
    await prisma.$transaction(async (tx) => {
      const updated = await tx.dailySiteReport.updateMany({
        where: { id: dsr.id, status: "SUBMITTED" },
        data: {
          status: "APPROVED",
          approvedBy: user.name,
          approvedAt: new Date(),
          rejectReason: null,
        },
      });
      if (updated.count !== 1) {
        throw new Error("DSR đã được duyệt hoặc không ở trạng thái chờ duyệt");
      }

      // Chỉ khi DSR được duyệt mới cộng tiến độ WBS
      for (const log of dsr.workLogs) {
        if (!log.taskId) continue;
        const task = await tx.projectTask.findUnique({ where: { id: log.taskId } });
        if (!task || task.projectId !== dsr.projectId) continue;
        const nextCompleted = Math.round((task.completedQty + log.qtyDoneToday) * 1000) / 1000;
        const nextPct =
          task.targetQty > 0
            ? Math.min(100, Math.round((nextCompleted / task.targetQty) * 1000) / 10)
            : task.progressPct;
        await tx.projectTask.update({
          where: { id: task.id },
          data: {
            completedQty: nextCompleted,
            progressPct: nextPct,
            status: nextPct >= 100 ? "DONE" : "IN_PROGRESS",
          },
        });
      }

      // Ghi nhận chấm công đã duyệt (trước đó approvedBy = null)
      await tx.laborTimesheet.updateMany({
        where: { dsrId: dsr.id, approvedBy: null },
        data: { approvedBy: user.name },
      });

      // Duyệt chi phí hiện trường đi kèm DSR (trước đó ở trạng thái DRAFT)
      await tx.projectExpense.updateMany({
        where: { dsrId: dsr.id, status: "DRAFT" },
        data: { status: "APPROVED", approvedBy: user.name },
      });

      await writeAudit(
        {
          actor: user,
          action: "DAILY_SITE_REPORT_APPROVED",
          entityType: "DAILY_SITE_REPORT",
          entityId: dsr.id,
          projectId: dsr.projectId,
          summary: `${user.name} duyệt DSR ${dsr.reportNo} — dự án ${dsr.project.code} (đã cộng ${dsr.workLogs.length} công tác vào tiến độ & lương)`,
          metadata: { reportNo: dsr.reportNo, workLogCount: dsr.workLogs.length },
        },
        tx
      );
    });
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Không duyệt được DSR" };
  }

  revalidatePath("/site-work");
  revalidatePath("/");
  revalidatePath("/workforce");
  revalidatePath(`/projects/${dsr.projectId}`);
  return { ok: true };
}

export async function rejectDailySiteReportAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "PM_SITE"]);
  if (!user) return { ok: false, error: ACCESS_DENIED_MESSAGE };
  const dsrId = String(formData.get("dsrId") ?? "");
  if (!dsrId) return { ok: false, error: "Thiếu phiếu DSR" };
  const reason = String(formData.get("reason") ?? "").trim() || "Không duyệt";

  const dsr = await prisma.dailySiteReport.findUnique({
    where: { id: dsrId },
    include: { project: { select: { code: true } } },
  });
  if (!dsr) return { ok: false, error: "Không tìm thấy phiếu DSR" };
  if (!(await canAccessProject(user, dsr.projectId))) {
    return { ok: false, error: "Bạn chưa được phân công vào dự án này." };
  }
  if (user.role === "PM_SITE") {
    const memberRole = await getProjectMemberRole(user.id, dsr.projectId);
    if (memberRole !== "PM") {
      return { ok: false, error: "Chỉ Giám đốc hoặc PM phụ trách dự án được từ chối nhật ký thi công." };
    }
    if (dsr.createdBy === user.name) {
      return { ok: false, error: "Không thể tự từ chối nhật ký thi công do chính mình lập." };
    }
  }
  if (dsr.status !== "SUBMITTED") {
    return { ok: false, error: "Chỉ từ chối được DSR đang chờ duyệt (SUBMITTED)" };
  }

  const updated = await prisma.dailySiteReport.updateMany({
    where: { id: dsr.id, status: "SUBMITTED" },
    data: {
      status: "REJECTED",
      rejectReason: reason,
      approvedBy: null,
      approvedAt: null,
    },
  });
  if (updated.count !== 1) {
    return { ok: false, error: "DSR đã được xử lý bởi người khác" };
  }

  await writeAudit({
    actor: user,
    action: "DAILY_SITE_REPORT_REJECTED",
    entityType: "DAILY_SITE_REPORT",
    entityId: dsr.id,
    projectId: dsr.projectId,
    summary: `${user.name} từ chối DSR ${dsr.reportNo} — ${dsr.project.code}${reason ? `: ${reason}` : ""}`,
    metadata: { reportNo: dsr.reportNo, reason },
  });

  revalidatePath("/site-work");
  revalidatePath("/");
  revalidatePath("/workforce");
  revalidatePath(`/projects/${dsr.projectId}`);
  return { ok: true };
}

export async function reopenDailySiteReportAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR"]);
  if (!user) return { ok: false, error: ACCESS_DENIED_MESSAGE };
  const dsrId = String(formData.get("dsrId") ?? "");
  if (!dsrId) return { ok: false, error: "Thiếu phiếu DSR" };

  const dsr = await prisma.dailySiteReport.findUnique({
    where: { id: dsrId },
    include: {
      project: { select: { code: true } },
      workLogs: true,
      timesheets: true,
    },
  });
  if (!dsr) return { ok: false, error: "Không tìm thấy phiếu DSR" };
  if (!(await canAccessProject(user, dsr.projectId))) {
    return { ok: false, error: "Bạn chưa được phân công vào dự án này." };
  }
  if (dsr.status !== "APPROVED") {
    return { ok: false, error: "Chỉ hoàn tác được DSR đã duyệt (APPROVED)" };
  }
  const period = dsr.reportDate.toISOString().slice(0, 7);
  const payrollLock = await prisma.payrollLock.findUnique({ where: { period } });
  if (payrollLock) {
    return {
      ok: false,
      error: `Kỳ lương ${period} đã bị khóa bởi ${payrollLock.lockedBy} — không thể hoàn tác DSR trong kỳ này.`,
    };
  }
  if (dsr.timesheets.some((t) => t.settlementId)) {
    return { ok: false, error: "Chấm công của DSR đã được quyết toán lương — không thể hoàn tác." };
  }

  try {
    await prisma.$transaction(async (tx) => {
      const updated = await tx.dailySiteReport.updateMany({
        where: { id: dsr.id, status: "APPROVED" },
        data: { status: "SUBMITTED", approvedBy: null, approvedAt: null },
      });
      if (updated.count !== 1) {
        throw new Error("DSR vừa được xử lý bởi giao dịch khác");
      }

      for (const log of dsr.workLogs) {
        if (!log.taskId) continue;
        const task = await tx.projectTask.findUnique({ where: { id: log.taskId } });
        if (!task || task.projectId !== dsr.projectId) continue;
        const nextCompleted = Math.max(
          0,
          Math.round((task.completedQty - log.qtyDoneToday) * 1000) / 1000
        );
        const nextPct =
          task.targetQty > 0
            ? Math.min(100, Math.round((nextCompleted / task.targetQty) * 1000) / 10)
            : 0;
        await tx.projectTask.update({
          where: { id: task.id },
          data: {
            completedQty: nextCompleted,
            progressPct: nextPct,
            status:
              nextCompleted <= 0.0001
                ? "NOT_STARTED"
                : nextPct >= 100
                  ? "DONE"
                  : "IN_PROGRESS",
          },
        });
      }

      await tx.laborTimesheet.updateMany({
        where: { dsrId: dsr.id },
        data: { approvedBy: null },
      });
      await tx.projectExpense.updateMany({
        where: { dsrId: dsr.id, status: "APPROVED" },
        data: { status: "DRAFT", approvedBy: null },
      });

      await writeAudit(
        {
          actor: user,
          action: "DAILY_SITE_REPORT_REOPENED",
          entityType: "DAILY_SITE_REPORT",
          entityId: dsr.id,
          projectId: dsr.projectId,
          summary: `${user.name} hoàn tác duyệt DSR ${dsr.reportNo} — ${dsr.project.code}: trả về chờ duyệt, trừ lại tiến độ WBS & tạm loại lương/chi phí khỏi P&L`,
          metadata: {
            reportNo: dsr.reportNo,
            workLogCount: dsr.workLogs.length,
            timesheetCount: dsr.timesheets.length,
          },
        },
        tx
      );
    });
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Không hoàn tác được DSR",
    };
  }

  revalidatePath("/site-work");
  revalidatePath("/");
  revalidatePath("/workforce");
  revalidatePath(`/projects/${dsr.projectId}`);
  return { ok: true };
}

export async function updateTimesheetAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "ACCOUNTING", "PM_SITE"]);
  if (!user) return { ok: false, error: ACCESS_DENIED_MESSAGE };
  const parsed = z
    .object({
      id: z.string().min(1, "Thiếu dòng chấm công"),
      shift: z.enum(["FULL_DAY", "MORNING", "AFTERNOON"]),
      workUnits: z.coerce.number().min(0.5, "Công tối thiểu 0.5").max(3, "Công tối đa 3"),
      overtimeHours: z.coerce.number().min(0, "Tăng ca không được âm").max(24),
      siteAllowanceAmount: z.coerce.number().min(0, "Phụ cấp không được âm"),
      note: z.string().trim().max(300).optional(),
    })
    .safeParse({
      id: formData.get("id"),
      shift: formData.get("shift"),
      workUnits: formData.get("workUnits"),
      overtimeHours: formData.get("overtimeHours") ?? 0,
      siteAllowanceAmount: formData.get("siteAllowanceAmount") ?? 0,
      note: formData.get("note") || undefined,
    });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu chấm công không hợp lệ" };
  }
  const d = parsed.data;
  const ts = await prisma.laborTimesheet.findUnique({
    where: { id: d.id },
    include: { worker: true, dsr: { select: { status: true, reportNo: true } }, project: { select: { code: true } } },
  });
  if (!ts) return { ok: false, error: "Không tìm thấy dòng chấm công" };
  if (!(await canAccessProject(user, ts.projectId))) {
    return { ok: false, error: "Bạn chưa được phân công vào dự án này." };
  }
  if (ts.settlementId) {
    return { ok: false, error: "Chấm công đã được quyết toán lương — không thể sửa." };
  }
  if (ts.dsr?.status === "APPROVED" && !["DIRECTOR", "ACCOUNTING"].includes(user.role)) {
    return { ok: false, error: "Chỉ Giám đốc hoặc Kế toán được sửa chấm công thuộc DSR đã duyệt." };
  }
  const period = ts.workDate.toISOString().slice(0, 7);
  const payrollLock = await prisma.payrollLock.findUnique({ where: { period } });
  if (payrollLock) {
    return { ok: false, error: `Kỳ lương ${period} đã bị khóa — không thể sửa chấm công.` };
  }
  const effectiveUnits = d.shift === "FULL_DAY" ? d.workUnits : 0.5;
  const newCost = calculateLaborDayCost({
    workerType: ts.worker.workerType,
    monthlyBaseSalary: ts.worker.monthlyBaseSalary,
    dailyWageRate: ts.worker.dailyWageRate,
    workUnits: effectiveUnits,
    overtimeHours: d.overtimeHours,
    siteAllowanceAmount: d.siteAllowanceAmount,
  });
  await prisma.laborTimesheet.update({
    where: { id: ts.id },
    data: {
      shift: d.shift,
      workUnits: effectiveUnits,
      overtimeHours: d.overtimeHours,
      siteAllowanceAmount: d.siteAllowanceAmount,
      computedLaborCost: newCost,
      assignedWorkNote: d.note || null,
      approvedBy: ts.dsr?.status === "APPROVED" ? (ts.approvedBy ?? user.name) : ts.approvedBy,
    },
  });
  await writeAudit({
    actor: user,
    action: "TIMESHEET_UPDATED",
    entityType: "LABOR_TIMESHEET",
    entityId: ts.id,
    projectId: ts.projectId,
    summary: `${user.name} sửa chấm công ${ts.worker.fullName} ngày ${ts.workDate.toLocaleDateString("vi-VN")} (${ts.project.code}${ts.dsr ? ` · ${ts.dsr.reportNo}` : ""}): ${ts.workUnits} → ${effectiveUnits} công, tăng ca ${d.overtimeHours}h, phụ cấp ${Math.round(d.siteAllowanceAmount).toLocaleString("vi-VN")} đ, lương ${Math.round(ts.computedLaborCost).toLocaleString("vi-VN")} → ${Math.round(newCost).toLocaleString("vi-VN")} đ`,
    metadata: {
      before: { shift: ts.shift, workUnits: ts.workUnits, overtimeHours: ts.overtimeHours, siteAllowanceAmount: ts.siteAllowanceAmount, computedLaborCost: ts.computedLaborCost },
      after: { shift: d.shift, workUnits: effectiveUnits, overtimeHours: d.overtimeHours, siteAllowanceAmount: d.siteAllowanceAmount, computedLaborCost: newCost },
    },
  });
  revalidatePath("/site-work");
  revalidatePath("/workforce");
  revalidatePath("/payroll");
  revalidatePath("/");
  revalidatePath(`/projects/${ts.projectId}`);
  return { ok: true };
}

export async function deleteDailySiteReportAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "PM_SITE"]);
  if (!user) {
    return { ok: false, error: ACCESS_DENIED_MESSAGE };
  }
  const dsrId = String(formData.get("dsrId") ?? "");
  if (!dsrId) return { ok: false, error: "Thiếu phiếu DSR" };

  const dsr = await prisma.dailySiteReport.findUnique({
    where: { id: dsrId },
    include: {
      project: { select: { code: true } },
      workLogs: true,
      timesheets: true,
    },
  });
  if (!dsr) return { ok: false, error: "Không tìm thấy phiếu DSR" };
  if (!(await canAccessProject(user, dsr.projectId))) {
    return { ok: false, error: "Bạn chưa được phân công vào dự án này." };
  }
  if (dsr.status === "APPROVED" && user.role !== "DIRECTOR") {
    return { ok: false, error: "Chỉ Giám đốc được xoá DSR đã duyệt." };
  }
  const period = dsr.reportDate.toISOString().slice(0, 7);
  const payrollLock = await prisma.payrollLock.findUnique({ where: { period } });
  if (payrollLock) {
    return {
      ok: false,
      error: `Kỳ lương ${period} đã bị khóa bởi ${payrollLock.lockedBy} — không thể xoá DSR trong kỳ này.`,
    };
  }
  if (dsr.timesheets.some((t) => t.settlementId)) {
    return { ok: false, error: "Chấm công của DSR đã được quyết toán lương — không thể xoá." };
  }

  const laborTotal = dsr.timesheets.reduce((s, t) => s + t.computedLaborCost, 0);
  await prisma.$transaction(async (tx) => {
    // Chỉ hoàn tác tiến độ WBS khi DSR đã được duyệt (DSR chờ duyệt/từ chối chưa từng cộng tiến độ)
    if (dsr.status === "APPROVED") {
      for (const log of dsr.workLogs) {
        if (!log.taskId) continue;
        const task = await tx.projectTask.findUnique({ where: { id: log.taskId } });
        if (!task || task.projectId !== dsr.projectId) continue;
        const nextCompleted = Math.max(0, Math.round((task.completedQty - log.qtyDoneToday) * 1000) / 1000);
        const nextPct =
          task.targetQty > 0
            ? Math.min(100, Math.round((nextCompleted / task.targetQty) * 1000) / 10)
            : 0;
        await tx.projectTask.update({
          where: { id: task.id },
          data: {
            completedQty: nextCompleted,
            progressPct: nextPct,
            status: nextCompleted <= 0.0001 ? "NOT_STARTED" : nextPct >= 100 ? "DONE" : "IN_PROGRESS",
          },
        });
      }
    }
    await tx.projectExpense.deleteMany({ where: { dsrId: dsr.id } });
    await tx.laborTimesheet.deleteMany({ where: { dsrId: dsr.id } });
    await tx.dailySiteReport.delete({ where: { id: dsr.id } });
    await writeAudit(
      {
        actor: user,
        action: "DAILY_SITE_REPORT_DELETED",
        entityType: "DAILY_SITE_REPORT",
        entityId: dsr.id,
        projectId: dsr.projectId,
        summary: `${user.name} xoá nhật ký ${dsr.reportNo} — ${dsr.project.code} (${dsr.workLogs.length} công tác, ${dsr.timesheets.length} lượt chấm công)`,
        metadata: {
          reportNo: dsr.reportNo,
          workLogCount: dsr.workLogs.length,
          timesheetCount: dsr.timesheets.length,
          laborTotal,
        },
      },
      tx
    );
  });

  revalidatePath("/");
  revalidatePath("/site-work");
  revalidatePath("/workforce");
  revalidatePath(`/projects/${dsr.projectId}`);
  return { ok: true };
}

const stockMoveSchema = z.object({
  movementType: z.enum([
    "ISSUE_PROJECT",
    "RETURN_PROJECT",
    "GRN_PO",
    "TRANSFER",
    "PROJECT_TO_PROJECT",
  ]),
  projectId: z.string().optional(),
  fromProjectId: z.string().optional(),
  warehouseId: z.string().min(1),
  toWarehouseId: z.string().optional(),
  itemId: z.string().min(1),
  inputQty: z.coerce.number().positive("Số lượng phải > 0"),
  inputUom: z.string().min(1),
  factorToBase: z.coerce.number().positive().default(1),
  notes: z.string().optional(),
  lotNo: z.string().trim().max(80).optional(),
  serialList: z.string().trim().max(500).optional(),
});

class StockValidationError extends Error {}

export async function createStockMovementAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "WAREHOUSE"]);
  if (!user) {
    return { ok: false, error: ACCESS_DENIED_MESSAGE };
  }

  const allowOverBoq = formData.get("allowOverBoq") === "on";
  const parsed = stockMoveSchema.safeParse({
    movementType: formData.get("movementType"),
    projectId: formData.get("projectId") || undefined,
    fromProjectId: formData.get("fromProjectId") || undefined,
    warehouseId: formData.get("warehouseId"),
    toWarehouseId: formData.get("toWarehouseId") || undefined,
    itemId: formData.get("itemId"),
    inputQty: formData.get("inputQty"),
    inputUom: formData.get("inputUom"),
    factorToBase: formData.get("factorToBase"),
    notes: formData.get("notes") || undefined,
    lotNo: formData.get("lotNo") || undefined,
    serialList: formData.get("serialList") || undefined,
  });

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu phiếu kho không hợp lệ" };
  }

  const data = parsed.data;
  const needsProject =
    data.movementType === "ISSUE_PROJECT" ||
    data.movementType === "RETURN_PROJECT" ||
    data.movementType === "PROJECT_TO_PROJECT";
  if (needsProject && !data.projectId) {
    return {
      ok: false,
      error:
        data.movementType === "PROJECT_TO_PROJECT"
          ? "Vui lòng chọn dự án đích cho phiếu chuyển trực tiếp"
          : "Vui lòng chọn dự án cho phiếu xuất/thu hồi",
    };
  }
  if (data.movementType === "PROJECT_TO_PROJECT") {
    if (!data.fromProjectId || data.fromProjectId === data.projectId) {
      return { ok: false, error: "Chọn dự án nguồn khác dự án đích để chuyển trực tiếp" };
    }
    const [fromAllowed, toAllowed] = await Promise.all([
      canAccessProject(user, data.fromProjectId!),
      canAccessProject(user, data.projectId!),
    ]);
    if (!fromAllowed || !toAllowed) {
      return { ok: false, error: "Bạn chưa được phân công vào dự án nguồn hoặc dự án đích." };
    }
  }
  if (data.movementType === "TRANSFER") {
    if (!data.toWarehouseId || data.toWarehouseId === data.warehouseId) {
      return { ok: false, error: "Kho nhận điều chuyển phải khác kho xuất" };
    }
  }

  const item = await prisma.item.findUnique({
    where: { id: data.itemId },
    include: { kitComponents: { include: { componentItem: true } } },
  });
  if (!item) {
    return { ok: false, error: "Không tìm thấy vật tư" };
  }

  const baseQty = convertToBaseQty(data.inputQty, data.factorToBase);
  const PREFIX = {
    ISSUE_PROJECT: "XK",
    RETURN_PROJECT: "TH",
    GRN_PO: "NK",
    TRANSFER: "DC",
    PROJECT_TO_PROJECT: "DC",
  } as const;
  type MoveType = keyof typeof PREFIX;

  const rawLines: Array<{
    itemId: string;
    itemName: string;
    inputQty: number;
    inputUom: string;
    baseQty: number;
    fallbackCost: number;
    lotNo: string | null;
    serialListJson: string | null;
  }> = [];
  const parsedSerialList = data.serialList
    ? Array.from(
        new Set(
          data.serialList
            .split(/[,\n;]+/)
            .map((s) => s.trim())
            .filter(Boolean)
        )
      )
    : [];
  const serialListJson = parsedSerialList.length > 0 ? JSON.stringify(parsedSerialList) : null;

  if (item.itemType === "KIT" && item.kitComponents.length > 0) {
    for (const comp of item.kitComponents) {
      const compQty = baseQty * comp.quantityPerKit;
      rawLines.push({
        itemId: comp.componentItemId,
        itemName: comp.componentItem.name,
        inputQty: compQty,
        inputUom: comp.uom,
        baseQty: compQty,
        fallbackCost: comp.componentItem.standardCost,
        lotNo: data.lotNo || null,
        serialListJson: comp.componentItem.trackSerial ? serialListJson : null,
      });
    }
  } else {
    rawLines.push({
      itemId: item.id,
      itemName: item.name,
      inputQty: data.inputQty,
      inputUom: data.inputUom,
      baseQty,
      fallbackCost: item.standardCost,
      lotNo: data.lotNo || null,
      serialListJson: item.trackSerial ? serialListJson : null,
    });
  }

  for (const line of rawLines) {
    if (!line.serialListJson) continue;
    const serials = JSON.parse(line.serialListJson) as string[];
    const requiredQty = Math.ceil(line.baseQty);
    if (serials.length < requiredQty) {
      return {
        ok: false,
        error: `Vật tư "${line.itemName}" được quản lý theo Serial: cần nhập ít nhất ${requiredQty} số serial (hiện có ${serials.length}).`,
      };
    }
  }

  try {
    const postOne = async (
      tx: Prisma.TransactionClient,
      moveType: MoveType,
      projectId: string | undefined,
      noteSuffix: string
    ) => {
      const increasesStock =
        moveType === "RETURN_PROJECT" || moveType === "GRN_PO" || moveType === "TRANSFER";
      const decreasesStock = moveType === "ISSUE_PROJECT" || moveType === "TRANSFER";
      const docNo = await nextDocNo(tx, PREFIX[moveType]);
      const effectiveNotes = `${data.notes?.trim() ?? ""}${noteSuffix}` || null;
      let overBoqApprovedBy: string | null = null;

      // Giá vốn xuất/hoàn kho = bình quân gia quyền các phiếu nhập mua (GRN_PO), fallback giá vốn chuẩn
      const avgCosts = await getAveragePurchaseCosts(
        tx,
        rawLines.map((l) => l.itemId)
      );
      const linesToCreate = rawLines.map((l) => {
        const avg = avgCosts.get(l.itemId);
        const unitCost = avg !== undefined && avg > 0 ? avg : l.fallbackCost;
        return {
          itemId: l.itemId,
          itemName: l.itemName,
          inputQty: l.inputQty,
          inputUom: l.inputUom,
          baseQty: l.baseQty,
          unitCostAtPosting: unitCost,
          totalCost: l.baseQty * unitCost,
          lotNo: l.lotNo,
          serialListJson: l.serialListJson,
        };
      });

      // Đối chiếu định mức BOQ hiện hành trước khi xuất công trình
      if (moveType === "ISSUE_PROJECT" && projectId) {
        const allowance = await computeProjectBoqAllowance(tx, projectId);
        if (allowance.hasBoq) {
          const requestedByItem = new Map<string, number>();
          const nameByItem = new Map<string, string>();
          for (const line of linesToCreate) {
            requestedByItem.set(line.itemId, (requestedByItem.get(line.itemId) ?? 0) + line.baseQty);
            nameByItem.set(line.itemId, line.itemName);
          }
          const over: string[] = [];
          for (const [itemId, qty] of requestedByItem) {
            const row = allowance.rows.find((r) => r.itemId === itemId);
            const remaining = row?.remainingBaseQty ?? 0;
            if (qty > remaining + 0.0001) {
              over.push(
                `${nameByItem.get(itemId) ?? itemId} (cần ${qty}, còn định mức ${Math.max(0, remaining)})`
              );
            }
          }
          if (over.length > 0) {
            if (user.role === "DIRECTOR" && allowOverBoq) {
              overBoqApprovedBy = user.name;
            } else {
              throw new StockValidationError(
                `Vượt định mức BOQ: ${over.join("; ")}. Cần Giám đốc tích "Ghi đè vượt định mức" để duyệt ngoại lệ.`
              );
            }
          }
        }
      }

      const fromWarehouseId =
        moveType === "ISSUE_PROJECT" || moveType === "TRANSFER"
          ? data.warehouseId
          : null;
      const toWarehouseId =
        moveType === "TRANSFER"
          ? data.toWarehouseId!
          : moveType === "GRN_PO" || moveType === "RETURN_PROJECT"
            ? data.warehouseId
            : null;

      // Kiểm tra tồn khả dụng (trừ phần đang giữ chỗ) và trừ tồn nguyên tử trong cùng transaction
      if (decreasesStock) {
        for (const line of linesToCreate) {
          const existing = await tx.stockBalance.findFirst({
            where: { warehouseId: data.warehouseId, itemId: line.itemId, projectId: null },
          });
          const onHand = existing?.onHandBaseQty ?? 0;
          const reserved = existing?.reservedBaseQty ?? 0;
          const available = onHand - reserved;
          if (!existing || available + 0.0001 < line.baseQty) {
            throw new StockValidationError(
              reserved > 0
                ? `Tồn kho khả dụng không đủ cho ${line.itemName}: cần ${line.baseQty}, hiện có ${onHand} (đang giữ chỗ ${reserved}, khả dụng ${Math.max(0, available)})`
                : `Tồn kho không đủ cho ${line.itemName}: cần ${line.baseQty}, hiện có ${onHand}`
            );
          }
          const decremented = await tx.stockBalance.updateMany({
            where: {
              id: existing.id,
              onHandBaseQty: { gte: line.baseQty + reserved },
            },
            data: { onHandBaseQty: { decrement: line.baseQty } },
          });
          if (decremented.count !== 1) {
            throw new StockValidationError(
              `Tồn kho khả dụng của ${line.itemName} vừa thay đổi bởi giao dịch khác, vui lòng thử lại`
            );
          }
        }
      }

      const movement = await tx.stockMovement.create({
        data: {
          docNo,
          movementType: moveType,
          fromWarehouseId,
          toWarehouseId,
          projectId: projectId || null,
          status: "POSTED",
          createdBy: user.name,
          overBoqApprovedBy,
          notes: effectiveNotes,
          lines: {
            create: linesToCreate.map(({ itemName: _itemName, ...line }) => line),
          },
        },
      });

      if (increasesStock) {
        for (const line of linesToCreate) {
          const targetWh = moveType === "TRANSFER" ? data.toWarehouseId! : data.warehouseId;
          const target = await tx.stockBalance.findFirst({
            where: { warehouseId: targetWh, itemId: line.itemId, projectId: null },
          });
          if (target) {
            await tx.stockBalance.update({
              where: { id: target.id },
              data: { onHandBaseQty: { increment: line.baseQty } },
            });
          } else {
            await tx.stockBalance.create({
              data: {
                warehouseId: targetWh,
                itemId: line.itemId,
                onHandBaseQty: line.baseQty,
              },
            });
          }
        }
      }

      // Sổ Serial: ghi nhận / cập nhật trạng thái theo từng số serial
      for (const line of linesToCreate) {
        if (!line.serialListJson) continue;
        const serials = JSON.parse(line.serialListJson) as string[];
        for (const serialNo of serials) {
          if (moveType === "TRANSFER") {
            const existingSerial = await tx.itemSerial.findUnique({
              where: { itemId_serialNo: { itemId: line.itemId, serialNo } },
            });
            if (existingSerial) {
              await tx.itemSerial.update({
                where: { id: existingSerial.id },
                data: { warehouseId: data.toWarehouseId!, movementId: movement.id },
              });
            }
          } else if (decreasesStock) {
            const existingSerial = await tx.itemSerial.findUnique({
              where: { itemId_serialNo: { itemId: line.itemId, serialNo } },
            });
            if (!existingSerial || existingSerial.status !== "IN_STOCK") {
              throw new StockValidationError(
                `Serial "${serialNo}" của ${line.itemName} không tồn tại hoặc không ở trạng thái trong kho`
              );
            }
            await tx.itemSerial.update({
              where: { id: existingSerial.id },
              data: { status: "ISSUED", projectId: projectId ?? existingSerial.projectId, movementId: movement.id },
            });
          } else if (increasesStock) {
            const targetWh = data.warehouseId;
            await tx.itemSerial.upsert({
              where: { itemId_serialNo: { itemId: line.itemId, serialNo } },
              create: {
                itemId: line.itemId,
                serialNo,
                warehouseId: targetWh,
                projectId: projectId ?? null,
                status: "IN_STOCK",
                movementId: movement.id,
              },
              update: {
                warehouseId: targetWh,
                projectId: projectId ?? null,
                status: "IN_STOCK",
                movementId: movement.id,
              },
            });
          }
        }
      }

      await writeAudit(
        {
          actor: user,
          action: `STOCK_${moveType}`,
          entityType: "STOCK_MOVEMENT",
          entityId: movement.id,
          projectId: projectId || null,
          summary: `${user.name} lập phiếu ${docNo} (${moveType}): ${item.name} × ${data.inputQty} ${data.inputUom}${overBoqApprovedBy ? " — Ghi đè vượt định mức BOQ" : ""}`,
          metadata: {
            docNo,
            movementType: moveType,
            itemId: item.id,
            inputQty: data.inputQty,
            inputUom: data.inputUom,
            baseQty,
            overBoqApprovedBy,
          },
        },
        tx
      );
    };

    await prisma.$transaction(async (tx) => {
      if (data.movementType === "PROJECT_TO_PROJECT") {
        await postOne(
          tx,
          "RETURN_PROJECT",
          data.fromProjectId,
          ` — hoàn dự án nguồn sang ${data.projectId}`
        );
        await postOne(
          tx,
          "ISSUE_PROJECT",
          data.projectId,
          ` — nhận chuyển trực tiếp từ ${data.fromProjectId}`
        );
      } else {
        await postOne(tx, data.movementType, data.projectId, "");
      }
    });
  } catch (err) {
    if (err instanceof StockValidationError) {
      return { ok: false, error: err.message };
    }
    throw err;
  }

  // Cảnh báo tồn dưới mức tối thiểu (không chặn nghiệp vụ nếu bước cảnh báo lỗi)
  try {
    const itemIds = Array.from(new Set(rawLines.map((l) => l.itemId)));
    const trackedItems = await prisma.item.findMany({
      where: { id: { in: itemIds }, minStock: { gt: 0 } },
      select: { id: true, sku: true, name: true, baseUom: true, minStock: true, maxStock: true },
    });
    if (trackedItems.length > 0) {
      const balances = await prisma.stockBalance.findMany({
        where: { itemId: { in: trackedItems.map((it) => it.id) } },
      });
      const today = new Date().toISOString().slice(0, 10);
      for (const tracked of trackedItems) {
        const totalOnHand = balances
          .filter((b) => b.itemId === tracked.id)
          .reduce((s, b) => s + b.onHandBaseQty, 0);
        if (totalOnHand < tracked.minStock) {
          await notifyRoles(["DIRECTOR", "WAREHOUSE"], {
            title: `Tồn kho dưới mức tối thiểu: ${tracked.sku}`,
            message: `${tracked.name} còn ${Math.round(totalOnHand * 100) / 100} ${tracked.baseUom}, dưới mức tối thiểu ${tracked.minStock} ${tracked.baseUom}.`,
            link: `/warehouse?tab=alerts&q=${encodeURIComponent(tracked.sku)}`,
            level: "WARNING",
            dedupeKey: `LOW_STOCK:${tracked.id}:${today}`,
          });
        }
      }
    }
  } catch (alertError) {
    console.error("[low-stock] Không kiểm tra được cảnh báo tồn kho:", alertError);
  }

  revalidatePath("/");
  revalidatePath("/warehouse");
  if (data.projectId) revalidatePath(`/projects/${data.projectId}`);
  if (data.fromProjectId) revalidatePath(`/projects/${data.fromProjectId}`);
  return { ok: true };
}

const qaqcSchema = z.object({
  projectId: z.string().min(1),
  zoneId: z.string().optional(),
  formType: z.enum([
    "SUBMITTAL",
    "MIR",
    "WIR",
    "PRESSURE_TEST",
    "COMMISSIONING",
    "HANDOVER",
  ]),
  title: z.string().min(3, "Nhập tiêu đề biên bản"),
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

export async function createQaqcFormAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "PM_SITE", "DESIGN"]);
  if (!user) {
    return { ok: false, error: ACCESS_DENIED_MESSAGE };
  }

  const parsed = qaqcSchema.safeParse({
    projectId: formData.get("projectId"),
    zoneId: formData.get("zoneId") || undefined,
    formType: formData.get("formType"),
    title: formData.get("title"),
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
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Biểu mẫu không hợp lệ" };
  }

  const data = parsed.data;
  if (!(await canAccessProject(user, data.projectId))) {
    return { ok: false, error: "Bạn chưa được phân công vào dự án này." };
  }
  if (data.zoneId) {
    const zone = await prisma.irrigationZone.findUnique({ where: { id: data.zoneId } });
    if (!zone || zone.projectId !== data.projectId) {
      return { ok: false, error: "Zone không thuộc dự án đã chọn" };
    }
  }
  const prefixMap: Record<string, string> = {
    SUBMITTAL: "SUB",
    MIR: "MIR",
    WIR: "WIR",
    PRESSURE_TEST: "PT",
    COMMISSIONING: "COM",
    HANDOVER: "HO",
  };

  const payload: Record<string, unknown> = {};
  if (data.formType === "PRESSURE_TEST") {
    if (data.testPressureBar !== undefined) payload.testPressureBar = data.testPressureBar;
    if (data.durationMinutes !== undefined) payload.durationMinutes = data.durationMinutes;
    if (data.result) payload.result = data.result;
  } else if (data.formType === "COMMISSIONING") {
    if (data.measuredFlowM3h !== undefined) payload.measuredFlowM3h = data.measuredFlowM3h;
    if (data.controllerProgram) payload.controllerProgram = data.controllerProgram;
    if (data.coverageCheck) payload.coverageCheck = data.coverageCheck;
  } else if (data.formType === "SUBMITTAL") {
    if (data.specItem) payload.specItem = data.specItem;
    if (data.specBrand) payload.specBrand = data.specBrand;
    if (data.supplierName) payload.supplierName = data.supplierName;
    if (data.coCqDoc) payload.coCqDoc = data.coCqDoc;
    if (data.result) payload.result = data.result;
  } else if (data.formType === "MIR") {
    if (data.lotRef) payload.lotRef = data.lotRef;
    if (data.inspectedQty) payload.inspectedQty = data.inspectedQty;
    if (data.result) payload.result = data.result;
  } else if (data.formType === "WIR") {
    if (data.hiddenWork) payload.hiddenWork = data.hiddenWork;
    if (data.elevationSpec) payload.elevationSpec = data.elevationSpec;
    if (data.result) payload.result = data.result;
  } else if (data.formType === "HANDOVER") {
    if (data.asBuiltDocs) payload.asBuiltDocs = data.asBuiltDocs;
    if (data.omGuide) payload.omGuide = data.omGuide;
    if (data.result) payload.result = data.result;
  }

  let attachments: string[] = [];
  if (data.attachmentsJson) {
    try {
      const parsedAttachments: unknown = JSON.parse(data.attachmentsJson);
      if (Array.isArray(parsedAttachments)) {
        attachments = parsedAttachments.filter(
          (p): p is string => typeof p === "string" && isSafeUploadPath(p)
        );
      }
    } catch {
      return { ok: false, error: "Danh sách tệp đính kèm không hợp lệ" };
    }
  }

  const nextStatus =
    data.result === "KHÔNG ĐẠT"
      ? "REJECTED_REWORK"
      : data.signedByClientName
        ? "APPROVED"
        : "SUBMITTED";

  await prisma.$transaction(async (tx) => {
    const formNo = await nextDocNo(tx, prefixMap[data.formType]);
    const form = await tx.qaqcForm.create({
      data: {
        formNo,
        projectId: data.projectId,
        zoneId: data.zoneId || null,
        formType: data.formType,
        title: data.title,
        status: nextStatus,
        formPayloadJson: Object.keys(payload).length > 0 ? JSON.stringify(payload) : null,
        attachmentsJson: attachments.length > 0 ? JSON.stringify(attachments) : null,
        signedByClientName: data.signedByClientName || null,
        signedAt: data.signedByClientName ? new Date() : null,
      },
    });
    if (data.formType === "HANDOVER" && form.status === "APPROVED") {
      await ensureWarrantyFromHandover(tx, {
        formId: form.id,
        formNo: form.formNo,
        projectId: data.projectId,
        actor: user,
        approvedAt: form.signedAt ?? undefined,
      });
    }
    await writeAudit(
      {
        actor: user,
        action: "QAQC_FORM_CREATED",
        entityType: "QAQC_FORM",
        entityId: form.id,
        projectId: data.projectId,
        summary: `${user.name} tạo biểu mẫu ${formNo} (${data.formType}) — ${data.title}`,
        metadata: { formNo, formType: data.formType, status: form.status },
      },
      tx
    );
  });

  revalidatePath("/qaqc");
  revalidatePath(`/projects/${data.projectId}`);
  return { ok: true };
}
