"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ACCESS_DENIED_MESSAGE, requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { nextDocNo } from "@/lib/doc-number";
import { canAccessProject } from "@/lib/project-access";

function revalidateCrm() {
  revalidatePath("/crm");
}

const LEAD_STAGES = ["NEW", "CONTACTED", "SURVEYING", "QUOTED", "NEGOTIATION", "WON", "LOST"] as const;
const LEAD_SOURCES = ["REFERRAL", "WEBSITE", "FACEBOOK", "ZALO", "EVENT", "OTHER"] as const;
const QUOTE_STATUSES = ["DRAFT", "SENT", "WON", "LOST", "EXPIRED"] as const;

const leadSchema = z.object({
  name: z.string().trim().min(2, "Nhập tên khách hàng / cơ hội"),
  contactName: z.string().trim().max(100).optional(),
  phone: z.string().trim().max(30).optional(),
  email: z.string().trim().email("Email không hợp lệ").max(120).optional(),
  source: z.enum(LEAD_SOURCES).default("REFERRAL"),
  stage: z.enum(LEAD_STAGES).default("NEW"),
  expectedValue: z.coerce.number().min(0).default(0),
  probability: z.coerce.number().int().min(0).max(100).default(10),
  ownerName: z.string().trim().max(100).optional(),
  lostReason: z.string().trim().max(500).optional(),
  nextActionDate: z.string().optional(),
  notes: z.string().trim().max(1000).optional(),
  customerId: z.string().optional(),
});

function parseDateOrNull(raw?: string | null): Date | null {
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

export async function createLeadAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "SALES"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const parsed = leadSchema.safeParse({
    name: formData.get("name"),
    contactName: formData.get("contactName") || undefined,
    phone: formData.get("phone") || undefined,
    email: formData.get("email") || undefined,
    source: formData.get("source") || "REFERRAL",
    stage: formData.get("stage") || "NEW",
    expectedValue: formData.get("expectedValue") ?? 0,
    probability: formData.get("probability") ?? 10,
    ownerName: formData.get("ownerName") || undefined,
    nextActionDate: formData.get("nextActionDate") || undefined,
    notes: formData.get("notes") || undefined,
    customerId: formData.get("customerId") || undefined,
  });
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Dữ liệu cơ hội không hợp lệ" };
  }
  const d = parsed.data;
  if (d.customerId) {
    const customer = await prisma.customer.findUnique({ where: { id: d.customerId } });
    if (!customer) return { ok: false as const, error: "Khách hàng liên kết không tồn tại" };
  }
  try {
    const lead = await prisma.$transaction(async (tx) => {
      const leadNo = await nextDocNo(tx, "CRM", { padStart: 4 });
      const created = await tx.crmLead.create({
        data: {
          leadNo,
          name: d.name,
          contactName: d.contactName || null,
          phone: d.phone || null,
          email: d.email || null,
          source: d.source,
          stage: d.stage,
          expectedValue: d.expectedValue,
          probability: d.probability,
          ownerName: d.ownerName || user.name,
          nextActionDate: parseDateOrNull(d.nextActionDate),
          notes: d.notes || null,
          customerId: d.customerId || null,
          createdBy: user.name,
        },
      });
      await writeAudit(
        {
          actor: user,
          action: "CRM_LEAD_CREATED",
          entityType: "CRM_LEAD",
          entityId: created.id,
          summary: `${user.name} tạo cơ hội ${created.leadNo} — ${created.name} (${Math.round(created.expectedValue).toLocaleString("vi-VN")} đ)`,
          metadata: { leadNo, stage: created.stage, expectedValue: created.expectedValue },
        },
        tx
      );
      return created;
    });
    revalidateCrm();
    return { ok: true as const, message: `Đã tạo cơ hội ${lead.leadNo}` };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Không tạo được cơ hội" };
  }
}

export async function updateLeadAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "SALES"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const parsed = z
    .object({
      id: z.string().min(1),
      name: z.string().trim().min(2, "Nhập tên khách hàng / cơ hội"),
      contactName: z.string().trim().max(100).optional(),
      phone: z.string().trim().max(30).optional(),
      email: z.string().trim().email("Email không hợp lệ").max(120).optional(),
      source: z.enum(LEAD_SOURCES),
      stage: z.enum(LEAD_STAGES),
      expectedValue: z.coerce.number().min(0).default(0),
      probability: z.coerce.number().int().min(0).max(100).default(10),
      ownerName: z.string().trim().max(100).optional(),
      lostReason: z.string().trim().max(500).optional(),
      nextActionDate: z.string().optional(),
      notes: z.string().trim().max(1000).optional(),
      customerId: z.string().optional(),
    })
    .safeParse({
      id: formData.get("id"),
      name: formData.get("name"),
      contactName: formData.get("contactName") || undefined,
      phone: formData.get("phone") || undefined,
      email: formData.get("email") || undefined,
      source: formData.get("source") || "REFERRAL",
      stage: formData.get("stage") || "NEW",
      expectedValue: formData.get("expectedValue") ?? 0,
      probability: formData.get("probability") ?? 10,
      ownerName: formData.get("ownerName") || undefined,
      lostReason: formData.get("lostReason") || undefined,
      nextActionDate: formData.get("nextActionDate") || undefined,
      notes: formData.get("notes") || undefined,
      customerId: formData.get("customerId") || undefined,
    });
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Dữ liệu cơ hội không hợp lệ" };
  }
  const d = parsed.data;
  const existing = await prisma.crmLead.findUnique({ where: { id: d.id } });
  if (!existing) return { ok: false as const, error: "Không tìm thấy cơ hội" };
  if (d.customerId) {
    const customer = await prisma.customer.findUnique({ where: { id: d.customerId }, select: { id: true } });
    if (!customer) return { ok: false as const, error: "Khách hàng liên kết không tồn tại" };
  }
  await prisma.crmLead.update({
    where: { id: existing.id },
    data: {
      name: d.name,
      contactName: d.contactName || null,
      phone: d.phone || null,
      email: d.email || null,
      source: d.source,
      stage: d.stage,
      expectedValue: d.expectedValue,
      probability: d.probability,
      ownerName: d.ownerName || null,
      lostReason: d.stage === "LOST" ? d.lostReason || null : null,
      nextActionDate: parseDateOrNull(d.nextActionDate),
      notes: d.notes || null,
      customerId: d.customerId || null,
    },
  });
  await writeAudit({
    actor: user,
    action: "CRM_LEAD_UPDATED",
    entityType: "CRM_LEAD",
    entityId: existing.id,
    summary: `${user.name} cập nhật cơ hội ${existing.leadNo} — ${d.name} (${d.stage})`,
    metadata: { leadNo: existing.leadNo, beforeStage: existing.stage, afterStage: d.stage },
  });
  revalidateCrm();
  return { ok: true as const };
}

export async function updateLeadStageAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "SALES"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const parsed = z
    .object({
      id: z.string().min(1),
      stage: z.enum(LEAD_STAGES),
      lostReason: z.string().trim().max(500).optional(),
    })
    .safeParse({
      id: formData.get("id"),
      stage: formData.get("stage"),
      lostReason: formData.get("lostReason") || undefined,
    });
  if (!parsed.success) return { ok: false as const, error: "Giai đoạn không hợp lệ" };
  if (parsed.data.stage === "LOST" && !parsed.data.lostReason) {
    return { ok: false as const, error: "Vui lòng nhập lý do trượt thầu" };
  }
  const lead = await prisma.crmLead.findUnique({ where: { id: parsed.data.id } });
  if (!lead) return { ok: false as const, error: "Không tìm thấy cơ hội" };
  const probability =
    parsed.data.stage === "WON"
      ? 100
      : parsed.data.stage === "LOST"
        ? 0
        : lead.probability;
  await prisma.crmLead.update({
    where: { id: lead.id },
    data: {
      stage: parsed.data.stage,
      probability,
      lostReason: parsed.data.stage === "LOST" ? parsed.data.lostReason || null : null,
    },
  });
  await writeAudit({
    actor: user,
    action: "CRM_LEAD_STAGE_CHANGED",
    entityType: "CRM_LEAD",
    entityId: lead.id,
    summary: `${user.name} chuyển cơ hội ${lead.leadNo} từ ${lead.stage} → ${parsed.data.stage}${parsed.data.lostReason ? ` — lý do: ${parsed.data.lostReason}` : ""}`,
    metadata: { leadNo: lead.leadNo, from: lead.stage, to: parsed.data.stage, lostReason: parsed.data.lostReason ?? null },
  });
  revalidateCrm();
  return { ok: true as const };
}

export async function deleteLeadAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { ok: false as const, error: "Thiếu cơ hội" };
  const lead = await prisma.crmLead.findUnique({ where: { id } });
  if (!lead) return { ok: false as const, error: "Không tìm thấy cơ hội" };
  await prisma.crmLead.delete({ where: { id } });
  await writeAudit({
    actor: user,
    action: "CRM_LEAD_DELETED",
    entityType: "CRM_LEAD",
    entityId: id,
    summary: `${user.name} xoá cơ hội ${lead.leadNo} — ${lead.name}`,
  });
  revalidateCrm();
  return { ok: true as const };
}

const quotationSchema = z.object({
  title: z.string().trim().min(2, "Nhập tên báo giá"),
  leadId: z.string().optional(),
  customerId: z.string().optional(),
  projectId: z.string().optional(),
  amount: z.coerce.number().positive("Giá trị báo giá phải > 0"),
  status: z.enum(QUOTE_STATUSES).default("DRAFT"),
  validUntil: z.string().optional(),
  notes: z.string().trim().max(1000).optional(),
});

export async function createQuotationAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "SALES"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const parsed = quotationSchema.safeParse({
    title: formData.get("title"),
    leadId: formData.get("leadId") || undefined,
    customerId: formData.get("customerId") || undefined,
    projectId: formData.get("projectId") || undefined,
    amount: formData.get("amount"),
    status: formData.get("status") || "DRAFT",
    validUntil: formData.get("validUntil") || undefined,
    notes: formData.get("notes") || undefined,
  });
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Dữ liệu báo giá không hợp lệ" };
  }
  const d = parsed.data;
  if (d.projectId && !(await canAccessProject(user, d.projectId))) {
    return { ok: false as const, error: "Bạn chưa được phân công vào dự án này." };
  }
  if (d.leadId) {
    const lead = await prisma.crmLead.findUnique({ where: { id: d.leadId }, select: { id: true } });
    if (!lead) return { ok: false as const, error: "Cơ hội liên kết không tồn tại" };
  }
  if (d.customerId) {
    const customer = await prisma.customer.findUnique({ where: { id: d.customerId }, select: { id: true } });
    if (!customer) return { ok: false as const, error: "Khách hàng liên kết không tồn tại" };
  }
  try {
    const quote = await prisma.$transaction(async (tx) => {
      const quoteNo = await nextDocNo(tx, "BG", { padStart: 4 });
      const created = await tx.quotation.create({
        data: {
          quoteNo,
          title: d.title,
          leadId: d.leadId || null,
          customerId: d.customerId || null,
          projectId: d.projectId || null,
          amount: d.amount,
          status: d.status,
          validUntil: parseDateOrNull(d.validUntil),
          notes: d.notes || null,
          createdBy: user.name,
        },
      });
      if (d.leadId && d.status === "SENT") {
        await tx.crmLead.update({ where: { id: d.leadId }, data: { stage: "QUOTED" } });
      }
      await writeAudit(
        {
          actor: user,
          action: "QUOTATION_CREATED",
          entityType: "QUOTATION",
          entityId: created.id,
          projectId: d.projectId || null,
          summary: `${user.name} tạo báo giá ${quoteNo} — ${d.title}: ${Math.round(d.amount).toLocaleString("vi-VN")} đ`,
          metadata: { quoteNo, amount: d.amount, status: d.status },
        },
        tx
      );
      return created;
    });
    revalidateCrm();
    return { ok: true as const, message: `Đã tạo báo giá ${quote.quoteNo}` };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Không tạo được báo giá" };
  }
}

export async function updateQuotationStatusAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "SALES"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const parsed = z
    .object({ id: z.string().min(1), status: z.enum(QUOTE_STATUSES) })
    .safeParse({ id: formData.get("id"), status: formData.get("status") });
  if (!parsed.success) return { ok: false as const, error: "Trạng thái báo giá không hợp lệ" };
  const quote = await prisma.quotation.findUnique({ where: { id: parsed.data.id } });
  if (!quote) return { ok: false as const, error: "Không tìm thấy báo giá" };
  await prisma.$transaction(async (tx) => {
    await tx.quotation.update({ where: { id: quote.id }, data: { status: parsed.data.status } });
    if (quote.leadId && (parsed.data.status === "WON" || parsed.data.status === "LOST")) {
      await tx.crmLead.updateMany({
        where: { id: quote.leadId },
        data: { stage: parsed.data.status, probability: parsed.data.status === "WON" ? 100 : 0 },
      });
    }
    await writeAudit(
      {
        actor: user,
        action: "QUOTATION_STATUS_CHANGED",
        entityType: "QUOTATION",
        entityId: quote.id,
        projectId: quote.projectId,
        summary: `${user.name} cập nhật báo giá ${quote.quoteNo}: ${quote.status} → ${parsed.data.status}`,
        metadata: { quoteNo: quote.quoteNo, from: quote.status, to: parsed.data.status },
      },
      tx
    );
  });
  revalidateCrm();
  return { ok: true as const };
}

export async function deleteQuotationAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "SALES"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { ok: false as const, error: "Thiếu báo giá" };
  const quote = await prisma.quotation.findUnique({ where: { id } });
  if (!quote) return { ok: false as const, error: "Không tìm thấy báo giá" };
  if (quote.status === "WON") {
    return { ok: false as const, error: "Báo giá đã thắng — không thể xoá." };
  }
  await prisma.quotation.delete({ where: { id } });
  await writeAudit({
    actor: user,
    action: "QUOTATION_DELETED",
    entityType: "QUOTATION",
    entityId: id,
    projectId: quote.projectId,
    summary: `${user.name} xoá báo giá ${quote.quoteNo} — ${quote.title}`,
  });
  revalidateCrm();
  return { ok: true as const };
}
