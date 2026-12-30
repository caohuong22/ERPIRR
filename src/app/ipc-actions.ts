"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ACCESS_DENIED_MESSAGE, requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { nextDocNo } from "@/lib/doc-number";
import { canAccessProject } from "@/lib/project-access";

function revalidateIpc(projectId: string) {
  revalidatePath("/qaqc");
  revalidatePath("/reports");
  revalidatePath("/projects");
  revalidatePath(`/projects/${projectId}`);
}

/** Lập đề nghị thanh toán IPC/AR từ biên bản nghiệm thu QA/QC đã duyệt. */
export async function createIpcFromQaqcAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "ACCOUNTING"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const parsed = z
    .object({
      qaqcFormId: z.string().min(1),
      grossAmount: z.coerce.number().positive("Giá trị nghiệm thu phải > 0"),
      dueDate: z.string().optional(),
      notes: z.string().trim().max(300).optional(),
    })
    .safeParse({
      qaqcFormId: formData.get("qaqcFormId"),
      grossAmount: formData.get("grossAmount"),
      dueDate: formData.get("dueDate") || undefined,
      notes: formData.get("notes") || undefined,
    });
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Dữ liệu IPC không hợp lệ" };
  }
  const d = parsed.data;
  const form = await prisma.qaqcForm.findUnique({
    where: { id: d.qaqcFormId },
    include: { project: { include: { customer: { select: { name: true } } } } },
  });
  if (!form) return { ok: false as const, error: "Không tìm thấy biên bản QA/QC" };
  if (!(await canAccessProject(user, form.projectId))) {
    return { ok: false as const, error: "Bạn chưa được phân công vào dự án này." };
  }
  if (form.status !== "APPROVED") {
    return { ok: false as const, error: "Chỉ lập IPC cho biên bản đã được duyệt (APPROVED)." };
  }
  const existing = await prisma.invoiceIpc.findUnique({ where: { qaqcFormId: form.id } });
  if (existing) {
    return { ok: false as const, error: `Biên bản ${form.formNo} đã có IPC ${existing.ipcNo}` };
  }
  const contract = await prisma.contract.findFirst({
    where: { projectId: form.projectId, status: { not: "TERMINATED" } },
    orderBy: { createdAt: "asc" },
  });
  if (!contract) return { ok: false as const, error: "Dự án chưa có hợp đồng để lập IPC" };
  const retentionPct =
    contract.retentionPct >= 0 && contract.retentionPct <= 0.2 ? contract.retentionPct : 0.05;
  const retentionDeducted = Math.round(d.grossAmount * retentionPct);
  const netPayableAmount = d.grossAmount - retentionDeducted;
  let dueDate: Date | null = null;
  if (d.dueDate) {
    dueDate = new Date(d.dueDate);
    if (Number.isNaN(dueDate.getTime())) return { ok: false as const, error: "Hạn thanh toán không hợp lệ" };
  }
  try {
    const ipc = await prisma.$transaction(async (tx) => {
      const previousBilled = await tx.invoiceIpc.aggregate({
        _sum: { grossAmount: true },
        where: { contractId: contract.id },
      });
      const ipcNo = await nextDocNo(tx, "IPC");
      const created = await tx.invoiceIpc.create({
        data: {
          ipcNo,
          projectId: form.projectId,
          contractId: contract.id,
          qaqcFormId: form.id,
          grossAmount: d.grossAmount,
          retentionDeducted,
          previousBilledAmount: previousBilled._sum.grossAmount ?? 0,
          netPayableAmount,
          status: "INVOICED",
          dueDate,
        },
      });
      await writeAudit(
        {
          actor: user,
          action: "IPC_CREATED_FROM_QAQC",
          entityType: "INVOICE_IPC",
          entityId: created.id,
          projectId: form.projectId,
          summary: `${user.name} lập IPC ${ipcNo} từ biên bản ${form.formNo}: nghiệm thu ${Math.round(d.grossAmount).toLocaleString("vi-VN")} đ, giữ bảo hành ${retentionDeducted.toLocaleString("vi-VN")} đ, phải thu ${netPayableAmount.toLocaleString("vi-VN")} đ`,
          metadata: { ipcNo, formNo: form.formNo, grossAmount: d.grossAmount, retentionDeducted, netPayableAmount },
        },
        tx
      );
      return created;
    });
    revalidateIpc(form.projectId);
    return { ok: true as const, message: `Đã lập IPC ${ipc.ipcNo} — phải thu ${Math.round(netPayableAmount).toLocaleString("vi-VN")} đ` };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Không lập được IPC" };
  }
}

/** Thu tiền cho IPC lập từ nghiệm thu QA/QC (chưa có Payment gắn mốc). */
export async function collectIpcPaymentAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "ACCOUNTING"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const ipcId = String(formData.get("ipcId") ?? "").trim();
  if (!ipcId) return { ok: false as const, error: "Thiếu phiếu IPC" };
  const ipc = await prisma.invoiceIpc.findUnique({
    where: { id: ipcId },
    include: { project: { include: { customer: { select: { name: true } } } } },
  });
  if (!ipc) return { ok: false as const, error: "Không tìm thấy phiếu IPC" };
  if (!(await canAccessProject(user, ipc.projectId))) {
    return { ok: false as const, error: "Bạn chưa được phân công vào dự án này." };
  }
  if (ipc.status === "PAID") return { ok: false as const, error: "IPC này đã thu đủ tiền" };
  const existingPayments = await prisma.payment.findMany({
    where: { referenceDocNo: ipc.ipcNo, direction: "INBOUND_AR" },
  });
  const alreadyPaid = existingPayments.reduce((s, p) => s + p.amount, 0);
  const outstanding = Math.round((ipc.netPayableAmount - alreadyPaid) * 100) / 100;
  if (outstanding <= 0.009) {
    await prisma.invoiceIpc.update({ where: { id: ipc.id }, data: { status: "PAID" } });
    return { ok: false as const, error: "IPC đã được thu đủ qua phiếu thu khác — đã đồng bộ trạng thái" };
  }
  try {
    await prisma.$transaction(async (tx) => {
      const paymentNo = await nextDocNo(tx, "PT");
      await tx.payment.create({
        data: {
          paymentNo,
          direction: "INBOUND_AR",
          projectId: ipc.projectId,
          targetType: "CUSTOMER",
          targetName: ipc.project.customer.name,
          referenceDocNo: ipc.ipcNo,
          amount: outstanding,
          notes: `Thu tiền theo nghiệm thu ${ipc.ipcNo}${ipc.retentionDeducted > 0 ? ` (giữ bảo hành ${Math.round(ipc.retentionDeducted).toLocaleString("vi-VN")} đ)` : ""}`,
        },
      });
      await tx.invoiceIpc.update({ where: { id: ipc.id }, data: { status: "PAID" } });
      await writeAudit(
        {
          actor: user,
          action: "IPC_PAYMENT_COLLECTED",
          entityType: "INVOICE_IPC",
          entityId: ipc.id,
          projectId: ipc.projectId,
          summary: `${user.name} thu tiền IPC ${ipc.ipcNo}: ${Math.round(outstanding).toLocaleString("vi-VN")} đ`,
          metadata: { ipcNo: ipc.ipcNo, paymentNo, amount: outstanding },
        },
        tx
      );
    });
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Không thu được IPC" };
  }
  revalidateIpc(ipc.projectId);
  return { ok: true as const, message: `Đã thu ${Math.round(outstanding).toLocaleString("vi-VN")} đ cho IPC ${ipc.ipcNo}` };
}
