"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { ACCESS_DENIED_MESSAGE, requireRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { nextDocNo } from "@/lib/doc-number";

function revalidateAllWorkforcePaths() {
  revalidatePath("/");
  revalidatePath("/workforce");
  revalidatePath("/site-work");
}

const workerSchema = z.object({
  fullName: z.string().trim().min(2, "Nhập họ tên nhân công"),
  workerType: z.enum(["INTERNAL_TECH", "DAILY_CASUAL"]),
  skillLevel: z.enum(["LEAD", "WORKER", "HELPER"]),
  phone: z.string().optional(),
  monthlyBaseSalary: z.coerce.number().min(0, "Lương tháng không được âm").default(0),
  dailyWageRate: z.coerce.number().min(0, "Đơn giá công nhật không được âm").default(0),
  defaultSiteAllowance: z.coerce.number().min(0, "Phụ cấp công trình không được âm").default(0),
  contractNo: z.string().trim().max(60).optional(),
  contractType: z.enum(["PROBATION", "FIXED", "INDEFINITE", "SEASONAL"]).default("INDEFINITE"),
  contractStartDate: z.string().optional(),
  contractEndDate: z.string().optional(),
  insuranceSalary: z.coerce.number().min(0, "Lương đóng BHXH không được âm").default(0),
  dependentCount: z.coerce.number().int().min(0).max(20).default(0),
});

const updateWorkerSchema = workerSchema.extend({
  id: z.string().trim().min(1, "Thiếu thông tin nhân công cần sửa"),
});

function parseOptionalDate(raw?: string | null): Date | null | "INVALID" {
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? "INVALID" : d;
}

function workerAuditSnapshot(w: {
  fullName: string;
  workerType: string;
  skillLevel: string;
  phone: string | null;
  monthlyBaseSalary: number;
  dailyWageRate: number;
  defaultSiteAllowance: number;
  isActive: boolean;
  contractNo?: string | null;
  contractType?: string;
  insuranceSalary?: number;
  dependentCount?: number;
}) {
  return {
    fullName: w.fullName,
    workerType: w.workerType,
    skillLevel: w.skillLevel,
    phone: w.phone,
    monthlyBaseSalary: w.monthlyBaseSalary,
    dailyWageRate: w.dailyWageRate,
    defaultSiteAllowance: w.defaultSiteAllowance,
    isActive: w.isActive,
    contractNo: w.contractNo ?? null,
    contractType: w.contractType ?? "INDEFINITE",
    insuranceSalary: w.insuranceSalary ?? 0,
    dependentCount: w.dependentCount ?? 0,
  };
}

export async function createWorkerAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "ACCOUNTING"]);
  if (!user) {
    return { ok: false, error: ACCESS_DENIED_MESSAGE };
  }

  const parsed = workerSchema.safeParse({
    fullName: formData.get("fullName"),
    workerType: formData.get("workerType"),
    skillLevel: formData.get("skillLevel"),
    phone: formData.get("phone") || undefined,
    monthlyBaseSalary: formData.get("monthlyBaseSalary"),
    dailyWageRate: formData.get("dailyWageRate"),
    defaultSiteAllowance: formData.get("defaultSiteAllowance"),
    contractNo: formData.get("contractNo") || undefined,
    contractType: formData.get("contractType") || "INDEFINITE",
    contractStartDate: formData.get("contractStartDate") || undefined,
    contractEndDate: formData.get("contractEndDate") || undefined,
    insuranceSalary: formData.get("insuranceSalary") ?? 0,
    dependentCount: formData.get("dependentCount") ?? 0,
  });

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu nhân công không hợp lệ" };
  }

  const d = parsed.data;
  const contractStartDate = parseOptionalDate(d.contractStartDate);
  const contractEndDate = parseOptionalDate(d.contractEndDate);
  if (contractStartDate === "INVALID" || contractEndDate === "INVALID") {
    return { ok: false, error: "Ngày hợp đồng không hợp lệ" };
  }
  if (contractStartDate && contractEndDate && contractEndDate < contractStartDate) {
    return { ok: false, error: "Ngày kết thúc hợp đồng phải sau ngày bắt đầu" };
  }
  const prefix = d.workerType === "INTERNAL_TECH" ? "NV" : "CN";
  const code = await nextDocNo(prisma, prefix, {
    includeYear: false,
    padStart: 2,
  });

  const createdWorker = await prisma.worker.create({
    data: {
      code,
      fullName: d.fullName.trim(),
      workerType: d.workerType,
      skillLevel: d.skillLevel,
      phone: d.phone || null,
      monthlyBaseSalary: d.workerType === "INTERNAL_TECH" ? d.monthlyBaseSalary : 0,
      dailyWageRate: d.workerType === "DAILY_CASUAL" ? d.dailyWageRate : 0,
      defaultSiteAllowance: d.defaultSiteAllowance,
      contractNo: d.contractNo || null,
      contractType: d.contractType,
      contractStartDate,
      contractEndDate,
      insuranceSalary: d.insuranceSalary,
      dependentCount: d.dependentCount,
      isActive: true,
    },
  });

  await writeAudit({
    actor: user,
    action: "WORKER_CREATED",
    entityType: "WORKER",
    entityId: createdWorker.id,
    summary: `${user.name} thêm nhân công ${createdWorker.code} — ${createdWorker.fullName}`,
    metadata: workerAuditSnapshot(createdWorker),
  });

  revalidateAllWorkforcePaths();
  return { ok: true };
}

export async function updateWorkerAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "ACCOUNTING"]);
  if (!user) {
    return { ok: false, error: ACCESS_DENIED_MESSAGE };
  }

  const parsed = updateWorkerSchema.safeParse({
    id: formData.get("id"),
    fullName: formData.get("fullName"),
    workerType: formData.get("workerType"),
    skillLevel: formData.get("skillLevel"),
    phone: optionalTrimmed(formData.get("phone")),
    monthlyBaseSalary: formData.get("monthlyBaseSalary") ?? 0,
    dailyWageRate: formData.get("dailyWageRate") ?? 0,
    defaultSiteAllowance: formData.get("defaultSiteAllowance") ?? 0,
    contractNo: optionalTrimmed(formData.get("contractNo")),
    contractType: formData.get("contractType") || "INDEFINITE",
    contractStartDate: optionalTrimmed(formData.get("contractStartDate")),
    contractEndDate: optionalTrimmed(formData.get("contractEndDate")),
    insuranceSalary: formData.get("insuranceSalary") ?? 0,
    dependentCount: formData.get("dependentCount") ?? 0,
  });

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu nhân công không hợp lệ" };
  }

  const d = parsed.data;
  const existing = await prisma.worker.findUnique({ where: { id: d.id } });
  if (!existing) {
    return { ok: false, error: "Không tìm thấy nhân công" };
  }
  const contractStartDate = parseOptionalDate(d.contractStartDate);
  const contractEndDate = parseOptionalDate(d.contractEndDate);
  if (contractStartDate === "INVALID" || contractEndDate === "INVALID") {
    return { ok: false, error: "Ngày hợp đồng không hợp lệ" };
  }
  if (contractStartDate && contractEndDate && contractEndDate < contractStartDate) {
    return { ok: false, error: "Ngày kết thúc hợp đồng phải sau ngày bắt đầu" };
  }

  const updated = await prisma.worker.update({
    where: { id: d.id },
    data: {
      fullName: d.fullName.trim(),
      workerType: d.workerType,
      skillLevel: d.skillLevel,
      phone: d.phone || null,
      monthlyBaseSalary: d.workerType === "INTERNAL_TECH" ? d.monthlyBaseSalary : 0,
      dailyWageRate: d.workerType === "DAILY_CASUAL" ? d.dailyWageRate : 0,
      defaultSiteAllowance: d.defaultSiteAllowance,
      contractNo: d.contractNo || null,
      contractType: d.contractType,
      contractStartDate,
      contractEndDate,
      insuranceSalary: d.insuranceSalary,
      dependentCount: d.dependentCount,
    },
  });

  await writeAudit({
    actor: user,
    action: "WORKER_UPDATED",
    entityType: "WORKER",
    entityId: updated.id,
    summary: `${user.name} cập nhật nhân công ${updated.code} — ${updated.fullName}`,
    metadata: { code: existing.code, before: workerAuditSnapshot(existing), after: workerAuditSnapshot(updated) },
  });

  revalidateAllWorkforcePaths();
  return { ok: true };
}

export async function toggleWorkerActiveAction(formData: FormData): Promise<void> {
  const user = await requireRole(["DIRECTOR", "ACCOUNTING"]);
  if (!user) return;

  const workerId = String(formData.get("workerId") ?? "");
  const nextActive = formData.get("nextActive") === "true";
  if (!workerId) return;

  const worker = await prisma.worker.findUnique({ where: { id: workerId } });
  if (!worker) return;

  await prisma.worker.update({
    where: { id: workerId },
    data: { isActive: nextActive },
  });

  await writeAudit({
    actor: user,
    action: nextActive ? "WORKER_ACTIVATED" : "WORKER_DEACTIVATED",
    entityType: "WORKER",
    entityId: worker.id,
    summary: `${user.name} ${nextActive ? "kích hoạt" : "tạm ngưng"} nhân công ${worker.code} — ${worker.fullName}`,
    metadata: { code: worker.code, isActive: nextActive },
  });

  revalidateAllWorkforcePaths();
}

const settlementSchema = z.object({
  projectId: z.string().min(1),
  workerId: z.string().min(1),
  txType: z.enum(["ADVANCE", "WEEKLY_PAYOUT", "MONTHLY_ALLOCATION", "ALLOWANCE_CLAIM"]),
  grossAmount: z.coerce.number().positive("Số tiền phải > 0"),
  deductedAdvanceAmount: z.coerce.number().min(0).default(0),
});

export async function createLaborSettlementAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "ACCOUNTING"]);
  if (!user) {
    return { ok: false, error: ACCESS_DENIED_MESSAGE };
  }

  const parsed = settlementSchema.safeParse({
    projectId: formData.get("projectId"),
    workerId: formData.get("workerId"),
    txType: formData.get("txType"),
    grossAmount: formData.get("grossAmount"),
    deductedAdvanceAmount: formData.get("deductedAdvanceAmount"),
  });

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu phiếu chi lương không hợp lệ" };
  }

  const d = parsed.data;
  const worker = await prisma.worker.findUnique({ where: { id: d.workerId } });
  if (!worker) return { ok: false, error: "Không tìm thấy nhân sự" };

  const netPayable = Math.max(0, d.grossAmount - d.deductedAdvanceAmount);
  const prefix = d.txType === "ADVANCE" ? "TU" : "CL";

  await prisma.$transaction(async (tx) => {
    const docNo = await nextDocNo(tx, prefix);
    const paymentNo = await nextDocNo(tx, "PC");
    const payment = await tx.payment.create({
      data: {
        paymentNo,
        direction: "OUTBOUND_AP",
        projectId: d.projectId,
        targetType: "WORKER",
        targetName: worker.fullName,
        referenceDocNo: docNo,
        amount: netPayable,
        paymentDate: new Date(),
        notes: `${d.txType === "ADVANCE" ? "Tạm ứng" : "Chi trả công/phụ cấp"} cho ${worker.fullName}`,
      },
    });

    await tx.laborAdvanceSettlement.create({
      data: {
        docNo,
        projectId: d.projectId,
        workerId: d.workerId,
        txType: d.txType,
        grossAmount: d.grossAmount,
        deductedAdvanceAmount: d.deductedAdvanceAmount,
        netPayableAmount: netPayable,
        paymentId: payment.id,
        status: "PAID",
        paidAt: new Date(),
      },
    });
  });

  revalidateAllWorkforcePaths();
  revalidatePath(`/projects/${d.projectId}`);
  return { ok: true };
}

const subcontractorSchema = z.object({
  name: z.string().min(2, "Nhập tên đội thi công / thầu phụ"),
  specialty: z.enum(["EXCAVATION", "PIPING", "ELECTRICAL_PUMP"]),
  phone: z.string().optional(),
  bankAccount: z.string().optional(),
});

export async function createSubcontractorAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "PM_SITE", "ACCOUNTING"]);
  if (!user) {
    return { ok: false, error: ACCESS_DENIED_MESSAGE };
  }

  const parsed = subcontractorSchema.safeParse({
    name: formData.get("name"),
    specialty: formData.get("specialty"),
    phone: formData.get("phone") || undefined,
    bankAccount: formData.get("bankAccount") || undefined,
  });

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu đội thi công không hợp lệ" };
  }

  const d = parsed.data;
  const code = await nextDocNo(prisma, "TP", {
    includeYear: false,
    padStart: 2,
  });
  await prisma.subcontractor.create({
    data: {
      code,
      name: d.name.trim(),
      specialty: d.specialty,
      phone: d.phone || null,
      bankAccount: d.bankAccount || null,
    },
  });

  revalidateAllWorkforcePaths();
  return { ok: true };
}

const workItemSchema = z.object({
  code: z.string().min(2, "Nhập mã công tác"),
  name: z.string().min(2, "Nhập tên công tác"),
  uom: z.string().min(1),
  defaultPieceRate: z.coerce.number().min(0).default(0),
});

export async function createWorkItemCatalogAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "DESIGN", "PM_SITE"]);
  if (!user) {
    return { ok: false, error: ACCESS_DENIED_MESSAGE };
  }

  const parsed = workItemSchema.safeParse({
    code: formData.get("code"),
    name: formData.get("name"),
    uom: formData.get("uom"),
    defaultPieceRate: formData.get("defaultPieceRate"),
  });

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu công tác không hợp lệ" };
  }

  const d = parsed.data;
  try {
    await prisma.workItemCatalog.create({
      data: {
        code: d.code.trim().toUpperCase(),
        name: d.name.trim(),
        uom: d.uom,
        defaultPieceRate: d.defaultPieceRate,
      },
    });
  } catch {
    return { ok: false, error: "Mã công tác đã tồn tại" };
  }

  revalidateAllWorkforcePaths();
  return { ok: true };
}

const subcontractorUpdateSchema = z.object({
  id: z.string().trim().min(1, "Thiếu đội thi công cần sửa"),
  name: z.string().trim().min(2, "Nhập tên đội thi công / thầu phụ"),
  specialty: z.enum(["EXCAVATION", "PIPING", "ELECTRICAL_PUMP"]),
  phone: z.string().trim().optional(),
  bankAccount: z.string().trim().optional(),
});

export async function updateSubcontractorAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "PM_SITE", "ACCOUNTING"]);
  if (!user) return { ok: false, error: ACCESS_DENIED_MESSAGE };
  const parsed = subcontractorUpdateSchema.safeParse({
    id: formData.get("id"),
    name: formData.get("name"),
    specialty: formData.get("specialty"),
    phone: formData.get("phone") || undefined,
    bankAccount: formData.get("bankAccount") || undefined,
  });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu đội thi công không hợp lệ" };
  }
  const d = parsed.data;
  const existing = await prisma.subcontractor.findUnique({ where: { id: d.id } });
  if (!existing) return { ok: false, error: "Không tìm thấy đội thi công" };
  await prisma.subcontractor.update({
    where: { id: existing.id },
    data: {
      name: d.name,
      specialty: d.specialty,
      phone: d.phone || null,
      bankAccount: d.bankAccount || null,
    },
  });
  await writeAudit({
    actor: user,
    action: "SUBCONTRACTOR_UPDATED",
    entityType: "SUBCONTRACTOR",
    entityId: existing.id,
    summary: `${user.name} cập nhật thầu phụ ${existing.code} — ${d.name} (${d.specialty})`,
    metadata: { code: existing.code, before: { name: existing.name, specialty: existing.specialty, phone: existing.phone }, after: { name: d.name, specialty: d.specialty, phone: d.phone } },
  });
  revalidateAllWorkforcePaths();
  revalidatePath("/projects");
  return { ok: true };
}

export async function deleteSubcontractorAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR"]);
  if (!user) return { ok: false, error: ACCESS_DENIED_MESSAGE };
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { ok: false, error: "Thiếu đội thi công cần xoá" };
  const existing = await prisma.subcontractor.findUnique({ where: { id } });
  if (!existing) return { ok: false, error: "Không tìm thấy đội thi công" };
  const [orders, workLogs] = await Promise.all([
    prisma.subcontractOrder.count({ where: { subcontractorId: id } }),
    prisma.dailyWorkLog.count({ where: { subcontractorId: id } }),
  ]);
  if (orders + workLogs > 0) {
    return { ok: false, error: "Thầu phụ đã có đơn giao khoán hoặc nhật ký thi công nên không thể xoá." };
  }
  await prisma.subcontractor.delete({ where: { id } });
  await writeAudit({
    actor: user,
    action: "SUBCONTRACTOR_DELETED",
    entityType: "SUBCONTRACTOR",
    entityId: id,
    summary: `${user.name} xoá thầu phụ ${existing.code} — ${existing.name}`,
    metadata: { code: existing.code, name: existing.name },
  });
  revalidateAllWorkforcePaths();
  revalidatePath("/projects");
  return { ok: true };
}

const workItemUpdateSchema = z.object({
  id: z.string().trim().min(1, "Thiếu công tác cần sửa"),
  name: z.string().trim().min(2, "Nhập tên công tác"),
  uom: z.string().trim().min(1, "Nhập đơn vị tính"),
  defaultPieceRate: z.coerce.number().min(0, "Đơn giá khoán không được âm").default(0),
  normManHours: z.coerce.number().min(0, "Định mức giờ công không được âm").default(0),
});

export async function updateWorkItemCatalogAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "DESIGN", "PM_SITE"]);
  if (!user) return { ok: false, error: ACCESS_DENIED_MESSAGE };
  const parsed = workItemUpdateSchema.safeParse({
    id: formData.get("id"),
    name: formData.get("name"),
    uom: formData.get("uom"),
    defaultPieceRate: formData.get("defaultPieceRate") ?? 0,
    normManHours: formData.get("normManHours") ?? 0,
  });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu công tác không hợp lệ" };
  }
  const d = parsed.data;
  const existing = await prisma.workItemCatalog.findUnique({ where: { id: d.id } });
  if (!existing) return { ok: false, error: "Không tìm thấy công tác" };
  await prisma.workItemCatalog.update({
    where: { id: existing.id },
    data: { name: d.name, uom: d.uom, defaultPieceRate: d.defaultPieceRate, normManHours: d.normManHours },
  });
  await writeAudit({
    actor: user,
    action: "WORK_ITEM_UPDATED",
    entityType: "WORK_ITEM_CATALOG",
    entityId: existing.id,
    summary: `${user.name} cập nhật công tác ${existing.code} — ${d.name} (${Math.round(d.defaultPieceRate).toLocaleString("vi-VN")} đ/${d.uom})`,
    metadata: { code: existing.code, before: { name: existing.name, uom: existing.uom, defaultPieceRate: existing.defaultPieceRate }, after: { name: d.name, uom: d.uom, defaultPieceRate: d.defaultPieceRate } },
  });
  revalidateAllWorkforcePaths();
  return { ok: true };
}

export async function deleteWorkItemCatalogAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR"]);
  if (!user) return { ok: false, error: ACCESS_DENIED_MESSAGE };
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { ok: false, error: "Thiếu công tác cần xoá" };
  const existing = await prisma.workItemCatalog.findUnique({ where: { id } });
  if (!existing) return { ok: false, error: "Không tìm thấy công tác" };
  const logs = await prisma.dailyWorkLog.count({ where: { workItemId: id } });
  if (logs > 0) {
    return { ok: false, error: "Công tác đã được dùng trong nhật ký thi công nên không thể xoá." };
  }
  await prisma.workItemCatalog.delete({ where: { id } });
  await writeAudit({
    actor: user,
    action: "WORK_ITEM_DELETED",
    entityType: "WORK_ITEM_CATALOG",
    entityId: id,
    summary: `${user.name} xoá công tác ${existing.code} — ${existing.name}`,
    metadata: { code: existing.code, name: existing.name },
  });
  revalidateAllWorkforcePaths();
  return { ok: true };
}

const customerSchema = z.object({
  name: z.string().trim().min(2, "Nhập tên khách hàng / chủ đầu tư"),
  customerType: z.enum(["INDIVIDUAL", "CONTRACTOR", "FARM", "DEALER"]),
  phone: z.string().optional(),
  email: z.string().trim().email("Email không hợp lệ").optional(),
  taxCode: z.string().optional(),
  billingAddress: z.string().optional(),
  creditLimit: z.coerce.number().min(0, "Hạn mức công nợ không được âm").default(0),
});

function optionalTrimmed(value: FormDataEntryValue | null): string | undefined {
  const text = typeof value === "string" ? value.trim() : "";
  return text || undefined;
}

function parseCustomerForm(formData: FormData) {
  return customerSchema.safeParse({
    name: formData.get("name"),
    customerType: formData.get("customerType"),
    phone: optionalTrimmed(formData.get("phone")),
    email: optionalTrimmed(formData.get("email")),
    taxCode: optionalTrimmed(formData.get("taxCode")),
    billingAddress: optionalTrimmed(formData.get("billingAddress")),
    creditLimit: formData.get("creditLimit") ?? 0,
  });
}

function customerAuditSnapshot(c: {
  name: string;
  customerType: string;
  phone: string | null;
  email: string | null;
  taxCode: string | null;
  billingAddress: string | null;
  creditLimit: number;
}) {
  return {
    name: c.name,
    customerType: c.customerType,
    phone: c.phone,
    email: c.email,
    taxCode: c.taxCode,
    billingAddress: c.billingAddress,
    creditLimit: c.creditLimit,
  };
}

export async function createCustomerAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "SALES"]);
  if (!user) {
    return { ok: false, error: ACCESS_DENIED_MESSAGE };
  }

  const parsed = parseCustomerForm(formData);

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu khách hàng không hợp lệ" };
  }

  const d = parsed.data;
  const code = await nextDocNo(prisma, "KH", {
    includeYear: false,
    padStart: 3,
  });
  const created = await prisma.customer.create({
    data: {
      code,
      name: d.name.trim(),
      customerType: d.customerType,
      phone: d.phone || null,
      email: d.email || null,
      taxCode: d.taxCode || null,
      billingAddress: d.billingAddress || null,
      creditLimit: d.creditLimit,
    },
  });

  await writeAudit({
    actor: user,
    action: "CUSTOMER_CREATED",
    entityType: "CUSTOMER",
    entityId: created.id,
    summary: `${user.name} thêm khách hàng ${created.code} — ${created.name}`,
    metadata: customerAuditSnapshot(created),
  });

  revalidatePath("/");
  revalidatePath("/projects");
  return { ok: true };
}

export async function updateCustomerAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "SALES"]);
  if (!user) {
    return { ok: false, error: ACCESS_DENIED_MESSAGE };
  }

  const id = optionalTrimmed(formData.get("id"));
  if (!id) {
    return { ok: false, error: "Thiếu thông tin khách hàng cần sửa" };
  }

  const parsed = parseCustomerForm(formData);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu khách hàng không hợp lệ" };
  }

  const existing = await prisma.customer.findUnique({ where: { id } });
  if (!existing) {
    return { ok: false, error: "Không tìm thấy khách hàng" };
  }

  const d = parsed.data;
  const updated = await prisma.customer.update({
    where: { id },
    data: {
      name: d.name.trim(),
      customerType: d.customerType,
      phone: d.phone || null,
      email: d.email || null,
      taxCode: d.taxCode || null,
      billingAddress: d.billingAddress || null,
      creditLimit: d.creditLimit,
    },
  });

  await writeAudit({
    actor: user,
    action: "CUSTOMER_UPDATED",
    entityType: "CUSTOMER",
    entityId: updated.id,
    summary: `${user.name} cập nhật khách hàng ${updated.code} — ${updated.name}`,
    metadata: {
      code: existing.code,
      before: customerAuditSnapshot(existing),
      after: customerAuditSnapshot(updated),
    },
  });

  revalidatePath("/");
  revalidatePath("/projects");
  return { ok: true };
}

const itemSchema = z.object({
  sku: z.string().min(2, "Nhập mã SKU"),
  name: z.string().min(2, "Nhập tên vật tư"),
  category: z.string().min(1),
  brand: z.string().optional(),
  baseUom: z.string().min(1),
  standardCost: z.coerce.number().min(0),
  listPrice: z.coerce.number().min(0),
  packUomName: z.string().optional(),
  packFactorToBase: z.coerce.number().optional(),
  initialStockQty: z.coerce.number().min(0).default(0),
});

export async function createCatalogItemAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "WAREHOUSE", "DESIGN"]);
  if (!user) {
    return { ok: false, error: ACCESS_DENIED_MESSAGE };
  }

  const parsed = itemSchema.safeParse({
    sku: formData.get("sku"),
    name: formData.get("name"),
    category: formData.get("category"),
    brand: formData.get("brand") || undefined,
    baseUom: formData.get("baseUom"),
    standardCost: formData.get("standardCost"),
    listPrice: formData.get("listPrice"),
    packUomName: formData.get("packUomName") || undefined,
    packFactorToBase: formData.get("packFactorToBase") || undefined,
    initialStockQty: formData.get("initialStockQty"),
  });

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu vật tư không hợp lệ" };
  }

  const d = parsed.data;
  try {
    await prisma.$transaction(async (tx) => {
      const item = await tx.item.create({
        data: {
          sku: d.sku.trim().toUpperCase(),
          name: d.name.trim(),
          itemType: "PRODUCT",
          category: d.category,
          brand: d.brand || null,
          baseUom: d.baseUom,
          standardCost: d.standardCost,
          listPrice: d.listPrice,
        },
      });

      if (d.packUomName && d.packFactorToBase && d.packFactorToBase > 1) {
        await tx.itemUomConversion.create({
          data: {
            itemId: item.id,
            uomName: d.packUomName.trim(),
            factorToBase: d.packFactorToBase,
            isDefaultPurchase: true,
          },
        });
      }

      if (d.initialStockQty > 0) {
        const mainWh = await tx.warehouse.findFirst({
          where: { warehouseType: "MAIN" },
        });
        if (mainWh) {
          await tx.stockBalance.create({
            data: {
              warehouseId: mainWh.id,
              itemId: item.id,
              onHandBaseQty: d.initialStockQty,
            },
          });
        }
      }
    });
  } catch {
    return { ok: false, error: "Mã SKU đã tồn tại trong danh mục" };
  }

  revalidatePath("/warehouse");
  revalidatePath("/projects");
  return { ok: true };
}
