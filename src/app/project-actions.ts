"use server";

import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ACCESS_DENIED_MESSAGE, requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { nextDocNo } from "@/lib/doc-number";
import { canAccessProject } from "@/lib/project-access";
import { calculateEffectiveBoqQty } from "@/lib/domain/irrigation-math";

function revalidateProjectPaths(projectId: string) {
  revalidatePath("/");
  revalidatePath("/projects");
  revalidatePath(`/projects/${projectId}`);
  revalidatePath("/site-work");
}

async function recalculateBoqVersionTotals(
  tx: Prisma.TransactionClient,
  boqVersionId: string
) {
  const version = await tx.boqVersion.findUnique({
    where: { id: boqVersionId },
    include: { lines: true },
  });
  if (!version) return;

  const totalCost = version.lines.reduce((s, l) => s + l.lineCost, 0);
  const totalSellBeforeTax = version.lines.reduce((s, l) => s + l.lineTotal, 0);
  const vatAmount = Math.round(totalSellBeforeTax * version.vatRate);
  const totalSellAfterTax = totalSellBeforeTax + vatAmount;
  const marginPercent =
    totalSellBeforeTax > 0
      ? Math.round(
          ((totalSellBeforeTax - totalCost) / totalSellBeforeTax) * 1000
        ) / 10
      : 0;

  await tx.boqVersion.update({
    where: { id: boqVersionId },
    data: {
      totalCost,
      totalSellBeforeTax,
      vatAmount,
      totalSellAfterTax,
      marginPercent,
    },
  });
}

const zoneSchema = z.object({
  projectId: z.string().min(1),
  zoneCode: z.string().min(1, "Nhập mã Zone (VD: Z03)"),
  zoneName: z.string().min(2, "Nhập tên Zone"),
  areaM2: z.coerce.number().min(0).default(0),
  emitterType: z.string().min(1),
  designFlowM3h: z.coerce.number().min(0).default(0),
  workingPressureBar: z.coerce.number().min(0).default(2.0),
  valveSize: z.string().optional(),
  controllerStationNo: z.coerce.number().optional(),
  scheduleNote: z.string().optional(),
});

export async function createZoneAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "DESIGN", "PM_SITE"]);
  if (!user) {
    return { ok: false, error: ACCESS_DENIED_MESSAGE };
  }

  const parsed = zoneSchema.safeParse({
    projectId: formData.get("projectId"),
    zoneCode: formData.get("zoneCode"),
    zoneName: formData.get("zoneName"),
    areaM2: formData.get("areaM2"),
    emitterType: formData.get("emitterType"),
    designFlowM3h: formData.get("designFlowM3h"),
    workingPressureBar: formData.get("workingPressureBar"),
    valveSize: formData.get("valveSize") || undefined,
    controllerStationNo: formData.get("controllerStationNo") || undefined,
    scheduleNote: formData.get("scheduleNote") || undefined,
  });

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu Zone không hợp lệ" };
  }

  const d = parsed.data;
  if (!(await canAccessProject(user, d.projectId))) {
    return { ok: false, error: "Bạn chưa được phân công vào dự án này." };
  }
  try {
    await prisma.irrigationZone.create({
      data: {
        projectId: d.projectId,
        zoneCode: d.zoneCode.trim().toUpperCase(),
        zoneName: d.zoneName.trim(),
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
    return { ok: false, error: "Mã Zone đã tồn tại trong dự án này" };
  }

  revalidateProjectPaths(d.projectId);
  return { ok: true };
}

const boqLineSchema = z.object({
  projectId: z.string().min(1),
  sectionTitle: z.string().min(2, "Nhập tên hạng mục BOQ"),
  zoneId: z.string().optional(),
  itemId: z.string().min(1),
  qty: z.coerce.number().positive("Số lượng phải > 0"),
  wastagePct: z.coerce.number().min(0).max(50).default(0),
  unitSellPrice: z.coerce.number().min(0).optional(),
});

export async function createBoqLineAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "DESIGN", "PM_SITE"]);
  if (!user) {
    return { ok: false, error: ACCESS_DENIED_MESSAGE };
  }

  const parsed = boqLineSchema.safeParse({
    projectId: formData.get("projectId"),
    sectionTitle: formData.get("sectionTitle"),
    zoneId: formData.get("zoneId") || undefined,
    itemId: formData.get("itemId"),
    qty: formData.get("qty"),
    wastagePct: formData.get("wastagePct"),
    unitSellPrice: formData.get("unitSellPrice") || undefined,
  });

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu BOQ chưa hợp lệ" };
  }

  const d = parsed.data;
  if (!(await canAccessProject(user, d.projectId))) {
    return { ok: false, error: "Bạn chưa được phân công vào dự án này." };
  }
  if (d.zoneId) {
    const zone = await prisma.irrigationZone.findUnique({ where: { id: d.zoneId } });
    if (!zone || zone.projectId !== d.projectId) {
      return { ok: false, error: "Zone không thuộc dự án đã chọn" };
    }
  }
  const latestVersion = await prisma.boqVersion.findFirst({
    where: { projectId: d.projectId },
    orderBy: { versionNo: "desc" },
    select: { status: true, versionNo: true },
  });
  if (latestVersion?.status === "APPROVED" || latestVersion?.status === "SUBMITTED") {
    return {
      ok: false,
      error: `BOQ v${latestVersion.versionNo} đang ${latestVersion.status === "APPROVED" ? "được duyệt và khóa" : "chờ duyệt"} — hãy import BOQ phiên bản mới để thay đổi khối lượng.`,
    };
  }
  const item = await prisma.item.findUnique({
    where: { id: d.itemId },
    include: { kitComponents: { include: { componentItem: true } } },
  });
  if (!item) return { ok: false, error: "Không tìm thấy vật tư" };

  const wastageRatio = d.wastagePct / 100;
  const effectiveQty = calculateEffectiveBoqQty(d.qty, wastageRatio);
  const unitSell = d.unitSellPrice ?? item.listPrice;
  const lineCost = effectiveQty * item.standardCost;
  const lineTotal = effectiveQty * unitSell;

  await prisma.$transaction(async (tx) => {
    let boqVersion = await tx.boqVersion.findFirst({
      where: { projectId: d.projectId },
      orderBy: { versionNo: "desc" },
    });

    if (!boqVersion) {
      boqVersion = await tx.boqVersion.create({
        data: {
          projectId: d.projectId,
          versionNo: 1,
          title: "BOQ Dự toán Khởi tạo v1",
          status: "DRAFT",
          vatRate: 0.08,
        },
      });
    }

    let section = await tx.boqSection.findFirst({
      where: {
        boqVersionId: boqVersion.id,
        title: d.sectionTitle.trim(),
      },
    });

    if (!section) {
      const secCount = await tx.boqSection.count({
        where: { boqVersionId: boqVersion.id },
      });
      section = await tx.boqSection.create({
        data: {
          boqVersionId: boqVersion.id,
          sortOrder: secCount + 1,
          sectionCode: String(secCount + 1),
          title: d.sectionTitle.trim(),
        },
      });
    }

    const kitSnapshotJson =
      item.itemType === "KIT" && item.kitComponents.length > 0
        ? JSON.stringify(
            item.kitComponents.map((kc) => ({
              sku: kc.componentItem.sku,
              name: kc.componentItem.name,
              qtyPerKit: kc.quantityPerKit,
              uom: kc.uom,
            }))
          )
        : null;

    await tx.boqLine.create({
      data: {
        boqVersionId: boqVersion.id,
        sectionId: section.id,
        zoneId: d.zoneId || null,
        itemId: item.id,
        qty: d.qty,
        uom: item.baseUom,
        wastagePct: wastageRatio,
        effectiveQty,
        unitCost: item.standardCost,
        unitSellPrice: unitSell,
        lineCost,
        lineTotal,
        kitSnapshotJson,
      },
    });

    await recalculateBoqVersionTotals(tx, boqVersion.id);
  });

  revalidateProjectPaths(d.projectId);
  return { ok: true };
}

const contractSchema = z.object({
  projectId: z.string().min(1),
  contractNo: z.string().min(2, "Nhập số Hợp đồng"),
  originalValue: z.coerce.number().positive("Giá trị hợp đồng phải > 0"),
  retentionPct: z.coerce.number().min(0).max(20).default(5),
  warrantyMonths: z.coerce.number().int().min(0).max(60).default(12),
  materialBudgetCap: z.coerce.number().min(0).default(0),
  laborBudgetCap: z.coerce.number().min(0).default(0),
});

export async function createContractAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "SALES"]);
  if (!user) {
    return { ok: false, error: ACCESS_DENIED_MESSAGE };
  }

  const parsed = contractSchema.safeParse({
    projectId: formData.get("projectId"),
    contractNo: formData.get("contractNo"),
    originalValue: formData.get("originalValue"),
    retentionPct: formData.get("retentionPct"),
    warrantyMonths: formData.get("warrantyMonths"),
    materialBudgetCap: formData.get("materialBudgetCap"),
    laborBudgetCap: formData.get("laborBudgetCap"),
  });

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu hợp đồng không hợp lệ" };
  }

  const d = parsed.data;
  if (!(await canAccessProject(user, d.projectId))) {
    return { ok: false, error: "Bạn chưa được phân công vào dự án này." };
  }
  try {
    await prisma.$transaction(async (tx) => {
      const latestBoq = await tx.boqVersion.findFirst({
        where: { projectId: d.projectId, status: "APPROVED" },
        orderBy: { versionNo: "desc" },
      });

      const contract = await tx.contract.create({
        data: {
          contractNo: d.contractNo.trim(),
          projectId: d.projectId,
          approvedBoqVersionId: latestBoq?.id ?? null,
          signedDate: new Date(),
          originalValue: d.originalValue,
          currentValue: d.originalValue,
          retentionPct: d.retentionPct / 100,
          warrantyMonths: d.warrantyMonths,
          status: "ACTIVE",
        },
      });

      // Tự tạo 3 mốc thanh toán mặc định chuẩn MEPF
      await tx.paymentMilestone.createMany({
        data: [
          {
            contractId: contract.id,
            sequenceNo: 1,
            milestoneName: "Đợt 1: Tạm ứng ký Hợp đồng",
            percentage: 30,
            amount: Math.round(d.originalValue * 0.3),
            triggerCondition: "ON_SIGN",
            status: "PENDING",
          },
          {
            contractId: contract.id,
            sequenceNo: 2,
            milestoneName: "Đợt 2: Giao vật tư & Thử áp đường ống",
            percentage: 40,
            amount: Math.round(d.originalValue * 0.4),
            triggerCondition: "ON_PRESSURE_TEST",
            status: "PENDING",
          },
          {
            contractId: contract.id,
            sequenceNo: 3,
            milestoneName: "Đợt 3: Nghiệm thu chạy thử & Bàn giao",
            percentage: 25,
            amount: Math.round(d.originalValue * 0.25),
            triggerCondition: "ON_HANDOVER",
            status: "PENDING",
          },
        ],
      });

      // Tạo khung ngân sách nếu dự án chưa có
      const existingBudgets = await tx.projectBudget.count({
        where: { projectId: d.projectId },
      });
      if (existingBudgets === 0) {
        const matCap =
          d.materialBudgetCap > 0
            ? d.materialBudgetCap
            : Math.round(d.originalValue * 0.5);
        const labCap =
          d.laborBudgetCap > 0
            ? d.laborBudgetCap
            : Math.round(d.originalValue * 0.2);

        await tx.projectBudget.createMany({
          data: [
            { projectId: d.projectId, costCategory: "MATERIAL", baselineAmount: matCap, currentCapAmount: matCap },
            { projectId: d.projectId, costCategory: "INTERNAL_LABOR", baselineAmount: Math.round(labCap * 0.5), currentCapAmount: Math.round(labCap * 0.5) },
            { projectId: d.projectId, costCategory: "CASUAL_LABOR", baselineAmount: Math.round(labCap * 0.2), currentCapAmount: Math.round(labCap * 0.2) },
            { projectId: d.projectId, costCategory: "SUBCONTRACT", baselineAmount: Math.round(labCap * 0.3), currentCapAmount: Math.round(labCap * 0.3) },
            { projectId: d.projectId, costCategory: "EQUIPMENT_RENTAL", baselineAmount: Math.round(d.originalValue * 0.03), currentCapAmount: Math.round(d.originalValue * 0.03) },
            { projectId: d.projectId, costCategory: "SITE_OVERHEAD", baselineAmount: Math.round(d.originalValue * 0.03), currentCapAmount: Math.round(d.originalValue * 0.03) },
          ],
        });
      }

      await tx.project.update({
        where: { id: d.projectId },
        data: { status: "EXECUTING" },
      });

      await writeAudit(
        {
          actor: user,
          action: "CONTRACT_CREATED",
          entityType: "CONTRACT",
          entityId: contract.id,
          projectId: d.projectId,
          summary: `${user.name} tạo hợp đồng ${contract.contractNo} — ${Math.round(d.originalValue).toLocaleString("vi-VN")} đ`,
          metadata: {
            contractNo: contract.contractNo,
            originalValue: d.originalValue,
            retentionPct: d.retentionPct,
            warrantyMonths: d.warrantyMonths,
          },
        },
        tx
      );
    });
  } catch {
    return { ok: false, error: "Số hợp đồng đã tồn tại hoặc lỗi tạo hợp đồng" };
  }

  revalidateProjectPaths(d.projectId);
  return { ok: true };
}

const milestoneSchema = z.object({
  projectId: z.string().min(1),
  contractId: z.string().min(1),
  milestoneName: z.string().min(2),
  percentage: z.coerce.number().positive().max(100),
  triggerCondition: z.string().min(1),
});

export async function createMilestoneAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "SALES", "ACCOUNTING"]);
  if (!user) {
    return { ok: false, error: ACCESS_DENIED_MESSAGE };
  }

  const parsed = milestoneSchema.safeParse({
    projectId: formData.get("projectId"),
    contractId: formData.get("contractId"),
    milestoneName: formData.get("milestoneName"),
    percentage: formData.get("percentage"),
    triggerCondition: formData.get("triggerCondition"),
  });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu mốc thanh toán không hợp lệ" };
  }

  const d = parsed.data;
  if (!(await canAccessProject(user, d.projectId))) {
    return { ok: false, error: "Bạn chưa được phân công vào dự án này." };
  }
  const contract = await prisma.contract.findUnique({
    where: { id: d.contractId },
    include: { milestones: true },
  });
  if (!contract) return { ok: false, error: "Không tìm thấy hợp đồng" };
  if (contract.projectId !== d.projectId) {
    return { ok: false, error: "Hợp đồng không thuộc dự án đã chọn" };
  }
  const currentPercent = contract.milestones.reduce((s, m) => s + m.percentage, 0);
  if (currentPercent + d.percentage > 100.001) {
    return {
      ok: false,
      error: `Tổng tỷ lệ các mốc thanh toán vượt 100% (hiện tại ${Math.round(currentPercent * 100) / 100}%, còn ${Math.max(0, Math.round((100 - currentPercent) * 100) / 100)}%)`,
    };
  }

  await prisma.paymentMilestone.create({
    data: {
      contractId: contract.id,
      sequenceNo: contract.milestones.length + 1,
      milestoneName: d.milestoneName.trim(),
      percentage: d.percentage,
      amount: Math.round((contract.currentValue * d.percentage) / 100),
      triggerCondition: d.triggerCondition,
      status: "PENDING",
    },
  });

  revalidateProjectPaths(d.projectId);
  return { ok: true };
}

export async function collectMilestonePaymentAction(formData: FormData): Promise<void> {
  const user = await requireRole(["DIRECTOR", "ACCOUNTING"]);
  if (!user) return;

  const milestoneId = String(formData.get("milestoneId") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  if (!milestoneId || !projectId) return;

  const milestone = await prisma.paymentMilestone.findUnique({
    where: { id: milestoneId },
    include: {
      invoicesIpc: true,
      contract: { include: { project: { include: { customer: true } } } },
    },
  });
  if (!milestone) return;

  // Chặn thu trùng: chỉ thu mốc đang chờ và chưa từng có IPC nào cho mốc này
  if (milestone.status !== "PENDING" && milestone.status !== "READY") return;
  if (milestone.invoicesIpc.length > 0) return;
  if (milestone.contract.projectId !== projectId) return;

  const contract = milestone.contract;
  const retentionDeducted = Math.round(
    milestone.amount * contract.retentionPct
  );
  const netPayableAmount = milestone.amount - retentionDeducted;

  await prisma.$transaction(async (tx) => {
    const previousBilled = await tx.invoiceIpc.aggregate({
      _sum: { grossAmount: true },
      where: { contractId: milestone.contractId },
    });

    const ipcNo = await nextDocNo(tx, "IPC");
    await tx.invoiceIpc.create({
      data: {
        ipcNo,
        projectId: contract.projectId,
        contractId: milestone.contractId,
        milestoneId: milestone.id,
        grossAmount: milestone.amount,
        retentionDeducted,
        previousBilledAmount: previousBilled._sum.grossAmount ?? 0,
        netPayableAmount,
        status: "PAID",
        dueDate: new Date(),
      },
    });

    const paymentNo = await nextDocNo(tx, "PT");
    await tx.payment.create({
      data: {
        paymentNo,
        direction: "INBOUND_AR",
        projectId: contract.projectId,
        targetType: "CUSTOMER",
        targetName: contract.project.customer.name,
        referenceDocNo: ipcNo,
        amount: netPayableAmount,
        paymentDate: new Date(),
        notes:
          retentionDeducted > 0
            ? `Thu tiền ${milestone.milestoneName} (đã giữ lại bảo hành ${retentionDeducted.toLocaleString("vi-VN")} đ)`
            : `Thu tiền ${milestone.milestoneName}`,
      },
    });

    await tx.paymentMilestone.update({
      where: { id: milestone.id },
      data: { status: "PAID" },
    });

    await writeAudit(
      {
        actor: user,
        action: "MILESTONE_PAYMENT_COLLECTED",
        entityType: "PAYMENT_MILESTONE",
        entityId: milestone.id,
        projectId: contract.projectId,
        summary: `${user.name} thu tiền mốc "${milestone.milestoneName}" — gross ${Math.round(milestone.amount).toLocaleString("vi-VN")} đ, giữ bảo hành ${Math.round(retentionDeducted).toLocaleString("vi-VN")} đ, thực thu ${Math.round(netPayableAmount).toLocaleString("vi-VN")} đ`,
        metadata: {
          milestoneId: milestone.id,
          ipcNo,
          paymentNo,
          grossAmount: milestone.amount,
          retentionDeducted,
          netPayableAmount,
        },
      },
      tx
    );
  });

  revalidateProjectPaths(contract.projectId);
  revalidatePath("/");
}

const voSchema = z.object({
  projectId: z.string().min(1),
  contractId: z.string().min(1),
  reason: z.enum(["CLIENT_CHANGE", "SITE_CONDITION", "TECH_ADJUSTMENT"]),
  description: z.string().min(3, "Nhập mô tả nội dung phát sinh"),
  costDelta: z.coerce.number(),
  sellDelta: z.coerce.number(),
  daysExtension: z.coerce.number().int().min(0).default(0),
});

export async function createVariationOrderAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "SALES", "DESIGN", "PM_SITE"]);
  if (!user) {
    return { ok: false, error: ACCESS_DENIED_MESSAGE };
  }

  const parsed = voSchema.safeParse({
    projectId: formData.get("projectId"),
    contractId: formData.get("contractId"),
    reason: formData.get("reason"),
    description: formData.get("description"),
    costDelta: formData.get("costDelta"),
    sellDelta: formData.get("sellDelta"),
    daysExtension: formData.get("daysExtension"),
  });

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu VO không hợp lệ" };
  }

  const d = parsed.data;
  if (!(await canAccessProject(user, d.projectId))) {
    return { ok: false, error: "Bạn chưa được phân công vào dự án này." };
  }
  const contract = await prisma.contract.findUnique({ where: { id: d.contractId } });
  if (!contract) return { ok: false, error: "Không tìm thấy hợp đồng" };
  if (contract.projectId !== d.projectId) {
    return { ok: false, error: "Hợp đồng không thuộc dự án đã chọn" };
  }
  await prisma.$transaction(async (tx) => {
    const voNo = await nextDocNo(tx, "VO");
    const vo = await tx.variationOrder.create({
      data: {
        voNo,
        contractId: d.contractId,
        projectId: d.projectId,
        reason: d.reason,
        description: d.description.trim(),
        // VO mới tạo ở trạng thái chờ Giám đốc duyệt; chỉ khi duyệt mới cộng vào HĐ & ngân sách
        status: "SUBMITTED",
        costDelta: d.costDelta,
        sellDelta: d.sellDelta,
        daysExtension: d.daysExtension,
      },
    });

    await writeAudit(
      {
        actor: user,
        action: "VARIATION_ORDER_CREATED",
        entityType: "VARIATION_ORDER",
        entityId: vo.id,
        projectId: d.projectId,
        summary: `${user.name} tạo VO ${voNo} (chờ Giám đốc duyệt): ${d.description.trim()} (bán ${Math.round(d.sellDelta).toLocaleString("vi-VN")} đ, chi phí ${Math.round(d.costDelta).toLocaleString("vi-VN")} đ)`,
        metadata: {
          voNo,
          costDelta: d.costDelta,
          sellDelta: d.sellDelta,
          daysExtension: d.daysExtension,
        },
      },
      tx
    );
  });

  revalidateProjectPaths(d.projectId);
  return { ok: true };
}

const taskSchema = z.object({
  projectId: z.string().min(1),
  zoneId: z.string().optional(),
  phaseCode: z.string().min(1),
  title: z.string().min(2, "Nhập tên đầu việc tiến độ"),
  targetQty: z.coerce.number().positive("Khối lượng mục tiêu > 0"),
  uom: z.string().min(1),
});

export async function createProjectTaskAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "DESIGN", "PM_SITE"]);
  if (!user) {
    return { ok: false, error: ACCESS_DENIED_MESSAGE };
  }

  const parsed = taskSchema.safeParse({
    projectId: formData.get("projectId"),
    zoneId: formData.get("zoneId") || undefined,
    phaseCode: formData.get("phaseCode"),
    title: formData.get("title"),
    targetQty: formData.get("targetQty"),
    uom: formData.get("uom"),
  });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu đầu việc không hợp lệ" };
  }

  const d = parsed.data;
  if (!(await canAccessProject(user, d.projectId))) {
    return { ok: false, error: "Bạn chưa được phân công vào dự án này." };
  }
  if (d.zoneId) {
    const zone = await prisma.irrigationZone.findUnique({ where: { id: d.zoneId } });
    if (!zone || zone.projectId !== d.projectId) {
      return { ok: false, error: "Zone không thuộc dự án đã chọn" };
    }
  }
  await prisma.projectTask.create({
    data: {
      projectId: d.projectId,
      zoneId: d.zoneId || null,
      phaseCode: d.phaseCode,
      title: d.title.trim(),
      targetQty: d.targetQty,
      uom: d.uom,
      status: "NOT_STARTED",
    },
  });

  revalidateProjectPaths(d.projectId);
  return { ok: true };
}

const STANDARD_WBS_PHASES = [
  { phaseCode: "P1_PREP", title: "1. Tập kết vật tư & Định vị tuyến ống / đầu tưới", uom: "m" },
  { phaseCode: "P2_MAIN_PUMP", title: "2. Đào rãnh, lắp ống trục chính & Trạm bơm / lọc", uom: "m" },
  { phaseCode: "P3_LATERAL_VALVE", title: "3. Lắp ống nhánh, hộp van điện từ & đi dây tín hiệu", uom: "m" },
  { phaseCode: "P4_PRESSURE_TEST", title: "4. Thử áp đường ống & Nghiệm thu phần ngầm (trước lấp đất)", uom: "zone" },
  { phaseCode: "P5_EMITTER_CTRL", title: "5. Lắp đầu tưới / dây nhỏ giọt & đấu nối tủ điều khiển", uom: "điểm" },
  { phaseCode: "P6_COMMISSION", title: "6. Chạy thử, căn chỉnh lưu lượng & Bàn giao", uom: "zone" },
] as const;

/** Khởi tạo nhanh 6 giai đoạn WBS chuẩn MEPF ngành tưới cho dự án (chỉ tạo phase chưa có). */
export async function generateStandardWbsAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "DESIGN", "PM_SITE"]);
  if (!user) return { ok: false, error: ACCESS_DENIED_MESSAGE };
  const projectId = String(formData.get("projectId") ?? "").trim();
  if (!projectId) return { ok: false, error: "Thiếu dự án" };
  if (!(await canAccessProject(user, projectId))) {
    return { ok: false, error: "Bạn chưa được phân công vào dự án này." };
  }
  const existing = await prisma.projectTask.findMany({
    where: { projectId },
    select: { phaseCode: true },
  });
  const existingPhases = new Set(existing.map((t) => t.phaseCode));
  const toCreate = STANDARD_WBS_PHASES.filter((p) => !existingPhases.has(p.phaseCode));
  if (toCreate.length === 0) {
    return { ok: false, error: "Dự án đã có đủ 6 giai đoạn WBS chuẩn." };
  }
  await prisma.$transaction(async (tx) => {
    await tx.projectTask.createMany({
      data: toCreate.map((p) => ({
        projectId,
        phaseCode: p.phaseCode,
        title: p.title,
        uom: p.uom,
        targetQty: 0,
        status: "NOT_STARTED",
      })),
    });
    await writeAudit(
      {
        actor: user,
        action: "STANDARD_WBS_GENERATED",
        entityType: "PROJECT_TASK",
        entityId: projectId,
        projectId,
        summary: `${user.name} khởi tạo ${toCreate.length} giai đoạn WBS chuẩn MEPF ngành tưới (${toCreate.map((p) => p.phaseCode).join(", ")})`,
        metadata: { phases: toCreate.map((p) => p.phaseCode) },
      },
      tx
    );
  });
  revalidateProjectPaths(projectId);
  revalidatePath("/site-work");
  return { ok: true };
}

const subcontractOrderSchema = z.object({
  projectId: z.string().min(1),
  subcontractorId: z.string().min(1),
  scopeDescription: z.string().min(3),
  pricingMode: z.enum(["UNIT_RATE", "LUMP_SUM"]),
  contractAmount: z.coerce.number().positive(),
});

export async function createSubcontractOrderAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "PM_SITE"]);
  if (!user) {
    return { ok: false, error: ACCESS_DENIED_MESSAGE };
  }

  const parsed = subcontractOrderSchema.safeParse({
    projectId: formData.get("projectId"),
    subcontractorId: formData.get("subcontractorId"),
    scopeDescription: formData.get("scopeDescription"),
    pricingMode: formData.get("pricingMode"),
    contractAmount: formData.get("contractAmount"),
  });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu giao khoán không hợp lệ" };
  }

  const d = parsed.data;
  if (!(await canAccessProject(user, d.projectId))) {
    return { ok: false, error: "Bạn chưa được phân công vào dự án này." };
  }
  await prisma.$transaction(async (tx) => {
    const orderNo = await nextDocNo(tx, "GK");
    await tx.subcontractOrder.create({
      data: {
        orderNo,
        projectId: d.projectId,
        subcontractorId: d.subcontractorId,
        scopeDescription: d.scopeDescription.trim(),
        pricingMode: d.pricingMode,
        contractAmount: d.contractAmount,
        status: "ACTIVE",
      },
    });
  });

  revalidateProjectPaths(d.projectId);
  revalidatePath("/workforce");
  return { ok: true };
}

const subcontractProgressSchema = z.object({
  projectId: z.string().min(1),
  subcontractOrderId: z.string().min(1),
  workDonePct: z.coerce.number().positive().max(100),
  certifiedAmount: z.coerce.number().positive(),
});

export async function recordSubcontractProgressAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "PM_SITE", "ACCOUNTING"]);
  if (!user) {
    return { ok: false, error: ACCESS_DENIED_MESSAGE };
  }

  const parsed = subcontractProgressSchema.safeParse({
    projectId: formData.get("projectId"),
    subcontractOrderId: formData.get("subcontractOrderId"),
    workDonePct: formData.get("workDonePct"),
    certifiedAmount: formData.get("certifiedAmount"),
  });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Số liệu nghiệm thu khoán chưa hợp lệ" };
  }

  const d = parsed.data;
  if (!(await canAccessProject(user, d.projectId))) {
    return { ok: false, error: "Bạn chưa được phân công vào dự án này." };
  }
  const order = await prisma.subcontractOrder.findUnique({
    where: { id: d.subcontractOrderId },
    include: { subcontractor: true, progressRecords: true },
  });
  if (!order) return { ok: false, error: "Không tìm thấy hợp đồng giao khoán" };
  if (order.projectId !== d.projectId) {
    return { ok: false, error: "Hợp đồng giao khoán không thuộc dự án này" };
  }
  const alreadyCertified = order.progressRecords.reduce((s, r) => s + r.certifiedAmount, 0);
  if (alreadyCertified + d.certifiedAmount > order.contractAmount + 0.01) {
    const remaining = Math.max(0, order.contractAmount - alreadyCertified);
    return {
      ok: false,
      error: `Giá trị nghiệm thu vượt giá trị còn lại của giao khoán ${order.orderNo} (còn ${Math.round(remaining).toLocaleString("vi-VN")} đ / tổng ${Math.round(order.contractAmount).toLocaleString("vi-VN")} đ)`,
    };
  }
  const projectContract = await prisma.contract.findFirst({
    where: { projectId: d.projectId },
    orderBy: { createdAt: "asc" },
    select: { retentionPct: true },
  });
  const retentionPct =
    projectContract && projectContract.retentionPct >= 0 && projectContract.retentionPct <= 0.2
      ? projectContract.retentionPct
      : 0.05;
  const retentionHeld = Math.round(d.certifiedAmount * retentionPct);
  const netPayable = d.certifiedAmount - retentionHeld;

  // Tự tổng hợp sản lượng từ DSR đã duyệt của đúng đội khoán này, trừ phần đã đối chiếu ở các đợt trước
  const approvedLogs = await prisma.dailyWorkLog.findMany({
    where: {
      projectId: d.projectId,
      subcontractorId: order.subcontractorId,
      dsr: { status: "APPROVED" },
    },
    select: { qtyDoneToday: true },
  });
  const totalLogged = approvedLogs.reduce((s, l) => s + l.qtyDoneToday, 0);
  const previouslyLinked = order.progressRecords.reduce(
    (s, r) => s + (r.linkedWorkLogsQty ?? 0),
    0
  );
  const linkedWorkLogsQty = Math.max(
    0,
    Math.round((totalLogged - previouslyLinked) * 1000) / 1000
  );

  await prisma.$transaction(async (tx) => {
    const paymentNo = await nextDocNo(tx, "PC");
    const payment = await tx.payment.create({
      data: {
        paymentNo,
        direction: "OUTBOUND_AP",
        projectId: d.projectId,
        targetType: "SUBCONTRACTOR",
        targetName: order.subcontractor.name,
        referenceDocNo: order.orderNo,
        amount: netPayable,
        paymentDate: new Date(),
        notes: `Thanh toán khoán đợt ${order.progressRecords.length + 1} (${order.orderNo})`,
      },
    });

    await tx.subcontractProgress.create({
      data: {
        subcontractOrderId: order.id,
        periodNo: order.progressRecords.length + 1,
        linkedWorkLogsQty,
        workDonePct: d.workDonePct,
        certifiedAmount: d.certifiedAmount,
        retentionHeldAmount: retentionHeld,
        netPayableAmount: netPayable,
        paymentId: payment.id,
        approvedBy: user.name,
      },
    });
  });

  revalidateProjectPaths(d.projectId);
  revalidatePath("/workforce");
  return { ok: true };
}
