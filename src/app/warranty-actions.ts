"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ACCESS_DENIED_MESSAGE, requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { nextDocNo } from "@/lib/doc-number";
import { canAccessProject } from "@/lib/project-access";

function revalidateWarranty(projectId?: string) {
  revalidatePath("/warranty");
  revalidatePath("/");
  if (projectId) revalidatePath(`/projects/${projectId}`);
}

const warrantySchema = z.object({
  projectId: z.string().min(1, "Chọn dự án"),
  contractId: z.string().min(1, "Chọn hợp đồng"),
  startDate: z.string().min(1, "Chọn ngày bắt đầu bảo hành"),
  endDate: z.string().min(1, "Chọn ngày kết thúc bảo hành"),
  maintenanceFrequency: z.enum(["NONE", "MONTHLY", "QUARTERLY"]),
  nextPmDate: z.string().optional(),
});

export async function createWarrantyRecordAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "PM_SITE"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };

  const parsed = warrantySchema.safeParse({
    projectId: formData.get("projectId"),
    contractId: formData.get("contractId"),
    startDate: formData.get("startDate"),
    endDate: formData.get("endDate"),
    maintenanceFrequency: formData.get("maintenanceFrequency"),
    nextPmDate: formData.get("nextPmDate") || undefined,
  });
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Dữ liệu bảo hành không hợp lệ" };
  }
  const d = parsed.data;
  if (!(await canAccessProject(user, d.projectId))) {
    return { ok: false as const, error: "Bạn chưa được phân công vào dự án này." };
  }
  const contract = await prisma.contract.findUnique({ where: { id: d.contractId } });
  if (!contract || contract.projectId !== d.projectId) {
    return { ok: false as const, error: "Hợp đồng không thuộc dự án đã chọn" };
  }
  const startDate = new Date(d.startDate);
  const endDate = new Date(d.endDate);
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate <= startDate) {
    return { ok: false as const, error: "Ngày bảo hành không hợp lệ (kết thúc phải sau bắt đầu)" };
  }
  let nextPmDate: Date | null = null;
  if (d.nextPmDate) {
    nextPmDate = new Date(d.nextPmDate);
    if (Number.isNaN(nextPmDate.getTime())) {
      return { ok: false as const, error: "Ngày bảo trì kế tiếp không hợp lệ" };
    }
  }

  const record = await prisma.warrantyRecord.create({
    data: {
      projectId: d.projectId,
      contractId: d.contractId,
      startDate,
      endDate,
      maintenanceFrequency: d.maintenanceFrequency,
      nextPmDate,
    },
  });
  await writeAudit({
    actor: user,
    action: "WARRANTY_CREATED",
    entityType: "WARRANTY_RECORD",
    entityId: record.id,
    projectId: d.projectId,
    summary: `${user.name} tạo hồ sơ bảo hành ${contract.contractNo} (${d.maintenanceFrequency})`,
    metadata: { contractNo: contract.contractNo, startDate: d.startDate, endDate: d.endDate },
  });
  revalidateWarranty(d.projectId);
  return { ok: true as const };
}

const ticketSchema = z.object({
  projectId: z.string().min(1, "Chọn dự án"),
  warrantyRecordId: z.string().optional(),
  ticketType: z.enum(["WARRANTY_FIX", "SCHEDULED_PM", "PAID_SERVICE"]),
  issueDescription: z.string().trim().min(5, "Mô tả sự cố tối thiểu 5 ký tự"),
  assignedTo: z.string().optional(),
  scheduledDate: z.string().optional(),
  chargeAmount: z.coerce.number().min(0).default(0),
});

export async function createServiceTicketAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "PM_SITE", "OM_TECH", "DESIGN"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };

  const parsed = ticketSchema.safeParse({
    projectId: formData.get("projectId"),
    warrantyRecordId: formData.get("warrantyRecordId") || undefined,
    ticketType: formData.get("ticketType"),
    issueDescription: formData.get("issueDescription"),
    assignedTo: formData.get("assignedTo") || undefined,
    scheduledDate: formData.get("scheduledDate") || undefined,
    chargeAmount: formData.get("chargeAmount") || 0,
  });
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Dữ liệu ticket không hợp lệ" };
  }
  const d = parsed.data;
  if (!(await canAccessProject(user, d.projectId))) {
    return { ok: false as const, error: "Bạn chưa được phân công vào dự án này." };
  }
  if (d.warrantyRecordId) {
    const warranty = await prisma.warrantyRecord.findUnique({ where: { id: d.warrantyRecordId } });
    if (!warranty || warranty.projectId !== d.projectId) {
      return { ok: false as const, error: "Hồ sơ bảo hành không thuộc dự án đã chọn" };
    }
  }

  let scheduledDate: Date | null = null;
  if (d.scheduledDate) {
    scheduledDate = new Date(d.scheduledDate);
    if (Number.isNaN(scheduledDate.getTime())) {
      return { ok: false as const, error: "Ngày hẹn xử lý không hợp lệ" };
    }
  }

  let ticketNo = "";
  await prisma.$transaction(async (tx) => {
    ticketNo = await nextDocNo(tx, "ST");
    const ticket = await tx.serviceTicket.create({
      data: {
        ticketNo,
        projectId: d.projectId,
        warrantyRecordId: d.warrantyRecordId || null,
        ticketType: d.ticketType,
        issueDescription: d.issueDescription,
        assignedTo: d.assignedTo?.trim() || null,
        scheduledDate,
        chargeAmount: d.chargeAmount,
        status: "OPEN",
      },
    });
    await writeAudit(
      {
        actor: user,
        action: "SERVICE_TICKET_CREATED",
        entityType: "SERVICE_TICKET",
        entityId: ticket.id,
        projectId: d.projectId,
        summary: `${user.name} tạo ticket ${ticketNo} (${d.ticketType}): ${d.issueDescription.slice(0, 80)}`,
        metadata: { ticketNo, ticketType: d.ticketType },
      },
      tx
    );
  });
  revalidateWarranty(d.projectId);
  return { ok: true as const };
}

const resolveTicketSchema = z.object({
  ticketId: z.string().min(1),
  partsUsedCost: z.coerce.number().min(0).default(0),
  chargeAmount: z.coerce.number().min(0).default(0),
});

export async function resolveServiceTicketAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "PM_SITE", "OM_TECH"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };

  const parsed = resolveTicketSchema.safeParse({
    ticketId: formData.get("ticketId"),
    partsUsedCost: formData.get("partsUsedCost") || 0,
    chargeAmount: formData.get("chargeAmount") || 0,
  });
  if (!parsed.success) {
    return { ok: false as const, error: "Dữ liệu hoàn tất ticket không hợp lệ" };
  }
  const d = parsed.data;
  const ticket = await prisma.serviceTicket.findUnique({
    where: { id: d.ticketId },
    include: {
      project: { select: { customer: { select: { name: true } } } },
      warrantyRecord: true,
    },
  });
  if (!ticket) return { ok: false as const, error: "Không tìm thấy ticket" };
  if (!(await canAccessProject(user, ticket.projectId))) {
    return { ok: false as const, error: "Bạn chưa được phân công vào dự án này." };
  }

  let expenseNo = "";
  let paymentNo = "";
  try {
    await prisma.$transaction(async (tx) => {
      const updated = await tx.serviceTicket.updateMany({
        where: { id: ticket.id, status: { not: "RESOLVED" } },
        data: {
          status: "RESOLVED",
          resolvedAt: new Date(),
          partsUsedCost: d.partsUsedCost,
          chargeAmount: d.chargeAmount,
        },
      });
      if (updated.count !== 1) throw new Error("Ticket đã được xử lý trước đó");

      // Vật tư sửa chữa tính vào chi phí dự án
      if (d.partsUsedCost > 0) {
        expenseNo = await nextDocNo(tx, "CP");
        await tx.projectExpense.create({
          data: {
            expenseNo,
            projectId: ticket.projectId,
            submittedBy: user.name,
            expenseCategory: "SITE_OVERHEAD",
            description: `Vật tư bảo hành / dịch vụ — ticket ${ticket.ticketNo}`,
            amount: d.partsUsedCost,
            expenseDate: new Date(),
            status: "APPROVED",
            approvedBy: user.name,
          },
        });
      }

      // Phí dịch vụ thu được ghi nhận vào dòng tiền thu của dự án
      if (d.chargeAmount > 0) {
        paymentNo = await nextDocNo(tx, "PT");
        await tx.payment.create({
          data: {
            paymentNo,
            direction: "INBOUND_AR",
            projectId: ticket.projectId,
            targetType: "CUSTOMER",
            targetName: ticket.project.customer.name,
            referenceDocNo: ticket.ticketNo,
            amount: d.chargeAmount,
            paymentDate: new Date(),
            notes: `Thu phí bảo hành / dịch vụ ticket ${ticket.ticketNo}`,
          },
        });
      }

      // Ticket bảo trì định kỳ: tự dời lần bảo trì kế tiếp theo chu kỳ
      if (ticket.ticketType === "SCHEDULED_PM" && ticket.warrantyRecord) {
        const freq = ticket.warrantyRecord.maintenanceFrequency;
        const months = freq === "MONTHLY" ? 1 : freq === "QUARTERLY" ? 3 : 0;
        if (months > 0) {
          const now = new Date();
          const base =
            ticket.warrantyRecord.nextPmDate && ticket.warrantyRecord.nextPmDate > now
              ? ticket.warrantyRecord.nextPmDate
              : now;
          const next = new Date(base);
          next.setMonth(next.getMonth() + months);
          await tx.warrantyRecord.update({
            where: { id: ticket.warrantyRecord.id },
            data: { nextPmDate: next },
          });
        }
      }

      await writeAudit(
        {
          actor: user,
          action: "SERVICE_TICKET_RESOLVED",
          entityType: "SERVICE_TICKET",
          entityId: ticket.id,
          projectId: ticket.projectId,
          summary: `${user.name} hoàn tất ticket ${ticket.ticketNo} (vật tư ${Math.round(d.partsUsedCost).toLocaleString("vi-VN")} đ, thu phí ${Math.round(d.chargeAmount).toLocaleString("vi-VN")} đ)`,
          metadata: {
            ticketNo: ticket.ticketNo,
            partsUsedCost: d.partsUsedCost,
            chargeAmount: d.chargeAmount,
            expenseNo: expenseNo || null,
            paymentNo: paymentNo || null,
          },
        },
        tx
      );
    });
  } catch (error) {
    return {
      ok: false as const,
      error: error instanceof Error ? error.message : "Không hoàn tất được ticket",
    };
  }
  revalidateWarranty(ticket.projectId);
  return { ok: true as const };
}

export async function updateWarrantyRecordAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "PM_SITE"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };

  const parsed = z
    .object({
      id: z.string().min(1, "Thiếu hồ sơ bảo hành cần sửa"),
      startDate: z.string().min(1, "Chọn ngày bắt đầu bảo hành"),
      endDate: z.string().min(1, "Chọn ngày kết thúc bảo hành"),
      maintenanceFrequency: z.enum(["NONE", "MONTHLY", "QUARTERLY"]),
      nextPmDate: z.string().optional(),
    })
    .safeParse({
      id: formData.get("id"),
      startDate: formData.get("startDate"),
      endDate: formData.get("endDate"),
      maintenanceFrequency: formData.get("maintenanceFrequency"),
      nextPmDate: formData.get("nextPmDate") || undefined,
    });
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Dữ liệu bảo hành không hợp lệ" };
  }
  const d = parsed.data;
  const record = await prisma.warrantyRecord.findUnique({ where: { id: d.id } });
  if (!record) return { ok: false as const, error: "Không tìm thấy hồ sơ bảo hành" };
  if (!(await canAccessProject(user, record.projectId))) {
    return { ok: false as const, error: "Bạn chưa được phân công vào dự án này." };
  }
  const startDate = new Date(d.startDate);
  const endDate = new Date(d.endDate);
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate <= startDate) {
    return { ok: false as const, error: "Ngày bảo hành không hợp lệ (kết thúc phải sau bắt đầu)" };
  }
  let nextPmDate: Date | null = null;
  if (d.nextPmDate) {
    nextPmDate = new Date(d.nextPmDate);
    if (Number.isNaN(nextPmDate.getTime())) {
      return { ok: false as const, error: "Ngày bảo trì kế tiếp không hợp lệ" };
    }
  }

  await prisma.warrantyRecord.update({
    where: { id: record.id },
    data: { startDate, endDate, maintenanceFrequency: d.maintenanceFrequency, nextPmDate },
  });
  await writeAudit({
    actor: user,
    action: "WARRANTY_UPDATED",
    entityType: "WARRANTY_RECORD",
    entityId: record.id,
    projectId: record.projectId,
    summary: `${user.name} cập nhật hồ sơ bảo hành (${d.maintenanceFrequency}): ${d.startDate} → ${d.endDate}`,
    metadata: {
      before: {
        startDate: record.startDate.toISOString(),
        endDate: record.endDate.toISOString(),
        maintenanceFrequency: record.maintenanceFrequency,
      },
      after: { startDate: d.startDate, endDate: d.endDate, maintenanceFrequency: d.maintenanceFrequency },
    },
  });
  revalidateWarranty(record.projectId);
  return { ok: true as const };
}

export async function deleteWarrantyRecordAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "PM_SITE"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { ok: false as const, error: "Thiếu hồ sơ bảo hành cần xoá" };
  const record = await prisma.warrantyRecord.findUnique({ where: { id } });
  if (!record) return { ok: false as const, error: "Không tìm thấy hồ sơ bảo hành" };
  if (!(await canAccessProject(user, record.projectId))) {
    return { ok: false as const, error: "Bạn chưa được phân công vào dự án này." };
  }
  const ticketCount = await prisma.serviceTicket.count({ where: { warrantyRecordId: id } });
  if (ticketCount > 0) {
    return { ok: false as const, error: "Hồ sơ bảo hành đang có ticket gắn vào nên không thể xoá." };
  }
  await prisma.warrantyRecord.delete({ where: { id } });
  await writeAudit({
    actor: user,
    action: "WARRANTY_DELETED",
    entityType: "WARRANTY_RECORD",
    entityId: id,
    projectId: record.projectId,
    summary: `${user.name} xoá hồ sơ bảo hành (${record.maintenanceFrequency})`,
    metadata: { startDate: record.startDate.toISOString(), endDate: record.endDate.toISOString() },
  });
  revalidateWarranty(record.projectId);
  return { ok: true as const };
}

export async function updateServiceTicketAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "PM_SITE", "OM_TECH", "DESIGN"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };

  const parsed = z
    .object({
      id: z.string().min(1, "Thiếu ticket cần sửa"),
      ticketType: z.enum(["WARRANTY_FIX", "SCHEDULED_PM", "PAID_SERVICE"]),
      issueDescription: z.string().trim().min(5, "Mô tả sự cố tối thiểu 5 ký tự"),
      assignedTo: z.string().trim().optional(),
      scheduledDate: z.string().optional(),
      chargeAmount: z.coerce.number().min(0).default(0),
    })
    .safeParse({
      id: formData.get("id"),
      ticketType: formData.get("ticketType"),
      issueDescription: formData.get("issueDescription"),
      assignedTo: formData.get("assignedTo") || undefined,
      scheduledDate: formData.get("scheduledDate") || undefined,
      chargeAmount: formData.get("chargeAmount") || 0,
    });
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Dữ liệu ticket không hợp lệ" };
  }
  const d = parsed.data;
  const ticket = await prisma.serviceTicket.findUnique({ where: { id: d.id } });
  if (!ticket) return { ok: false as const, error: "Không tìm thấy ticket" };
  if (!(await canAccessProject(user, ticket.projectId))) {
    return { ok: false as const, error: "Bạn chưa được phân công vào dự án này." };
  }
  let scheduledDate: Date | null = null;
  if (d.scheduledDate) {
    scheduledDate = new Date(d.scheduledDate);
    if (Number.isNaN(scheduledDate.getTime())) {
      return { ok: false as const, error: "Ngày hẹn xử lý không hợp lệ" };
    }
  }
  await prisma.serviceTicket.update({
    where: { id: ticket.id },
    data: {
      ticketType: d.ticketType,
      issueDescription: d.issueDescription,
      assignedTo: d.assignedTo || null,
      scheduledDate,
      chargeAmount: d.chargeAmount,
    },
  });
  await writeAudit({
    actor: user,
    action: "SERVICE_TICKET_UPDATED",
    entityType: "SERVICE_TICKET",
    entityId: ticket.id,
    projectId: ticket.projectId,
    summary: `${user.name} sửa ticket ${ticket.ticketNo} (${d.ticketType}): ${d.issueDescription.slice(0, 80)}`,
    metadata: { ticketNo: ticket.ticketNo, before: { ticketType: ticket.ticketType, chargeAmount: ticket.chargeAmount }, after: { ticketType: d.ticketType, chargeAmount: d.chargeAmount } },
  });
  revalidateWarranty(ticket.projectId);
  return { ok: true as const };
}

export async function deleteServiceTicketAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { ok: false as const, error: "Thiếu ticket cần xoá" };
  const ticket = await prisma.serviceTicket.findUnique({ where: { id } });
  if (!ticket) return { ok: false as const, error: "Không tìm thấy ticket" };
  await prisma.serviceTicket.delete({ where: { id } });
  await writeAudit({
    actor: user,
    action: "SERVICE_TICKET_DELETED",
    entityType: "SERVICE_TICKET",
    entityId: id,
    projectId: ticket.projectId,
    summary: `${user.name} xoá ticket ${ticket.ticketNo} (${ticket.ticketType})`,
    metadata: { ticketNo: ticket.ticketNo, ticketType: ticket.ticketType, chargeAmount: ticket.chargeAmount },
  });
  revalidateWarranty(ticket.projectId);
  return { ok: true as const };
}
