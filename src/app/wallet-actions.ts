"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ACCESS_DENIED_MESSAGE, requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { nextDocNo } from "@/lib/doc-number";
import { canAccessProject } from "@/lib/project-access";
import { isSafeUploadPath, saveUpload, uploadFileExists } from "@/lib/storage";
import { decisionButtons, notifyTelegram } from "@/lib/telegram";
import { normalizeText } from "@/lib/text";
import {
  BusinessRuleError,
  disburseAdvanceCore,
  reviewAdvanceCore,
  reviewExpenseClaimCore,
} from "@/lib/wallet-core";

type SimpleActionResult = { ok: boolean; error?: string };

async function runTransaction(action: () => Promise<unknown>): Promise<SimpleActionResult> {
  try {
    await action();
    return { ok: true };
  } catch (error) {
    if (error instanceof BusinessRuleError) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

function revalidateWallet() {
  revalidatePath("/");
  revalidatePath("/wallet");
  revalidatePath("/projects");
}

async function ensureWallet(userId: string) {
  return prisma.engineerWallet.upsert({
    where: { userId },
    create: { userId, balance: 0, advanceLimit: 10_000_000 },
    update: {},
  });
}

const advanceSchema = z.object({
  projectId: z.string().min(1, "Chọn công trình"),
  amount: z.coerce.number().positive("Số tiền phải > 0"),
  purpose: z.string().min(3, "Nhập mục đích tạm ứng"),
});

export async function requestAdvanceAction(formData: FormData) {
  const user = await requireRole(["PM_SITE", "DESIGN", "SALES"]);
  if (!user) return { ok: false, error: ACCESS_DENIED_MESSAGE };

  const parsed = advanceSchema.safeParse({
    projectId: formData.get("projectId"),
    amount: formData.get("amount"),
    purpose: formData.get("purpose"),
  });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ" };
  }
  const d = parsed.data;
  if (!(await canAccessProject(user, d.projectId))) {
    return { ok: false, error: "Bạn chưa được phân công vào dự án này." };
  }
  const wallet = await ensureWallet(user.id);
  if (wallet.advanceLimit > 0) {
    // Kiểm tra dư nợ tạm ứng luỹ kế: số dư ví đang giữ + các đề xuất chờ duyệt/đã duyệt chưa giải ngân
    const pendingAgg = await prisma.cashAdvanceRequest.aggregate({
      _sum: { amount: true },
      where: { walletId: wallet.id, status: { in: ["PENDING", "APPROVED"] } },
    });
    const exposure = Math.max(0, wallet.balance) + (pendingAgg._sum.amount ?? 0);
    const remainingLimit = Math.max(0, wallet.advanceLimit - exposure);
    if (d.amount > remainingLimit + 1) {
      return {
        ok: false,
        error: `Vượt hạn mức tạm ứng luỹ kế: hạn mức ${Math.round(wallet.advanceLimit).toLocaleString("vi-VN")} đ, đang chiếm ${Math.round(exposure).toLocaleString("vi-VN")} đ, còn được đề xuất ${Math.round(remainingLimit).toLocaleString("vi-VN")} đ`,
      };
    }
  }

  let createdRequestNo = "";
  let createdRequestId = "";
  await prisma.$transaction(async (tx) => {
    const requestNo = await nextDocNo(tx, "UT");
    createdRequestNo = requestNo;
    const created = await tx.cashAdvanceRequest.create({
      data: {
        requestNo,
        walletId: wallet.id,
        projectId: d.projectId,
        amount: d.amount,
        purpose: d.purpose.trim(),
        status: "PENDING",
      },
    });
    createdRequestId = created.id;
    await writeAudit(
      {
        actor: user,
        action: "ADVANCE_REQUESTED",
        entityType: "CASH_ADVANCE",
        entityId: created.id,
        projectId: d.projectId,
        summary: `${user.name} đề xuất tạm ứng ${requestNo} — ${Math.round(d.amount).toLocaleString("vi-VN")} đ (${d.purpose.trim()})`,
        metadata: { requestNo, amount: d.amount },
      },
      tx
    );
  });
  await notifyTelegram(
    `💸 Đề xuất tạm ứng mới ${createdRequestNo}: ${user.name} — ${Math.round(d.amount).toLocaleString("vi-VN")} đ (${d.purpose.trim()})`,
    decisionButtons("adv", createdRequestId)
  );
  revalidateWallet();
  return { ok: true };
}

export async function reviewAdvanceAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR"]);
  if (!user) return { ok: false, error: ACCESS_DENIED_MESSAGE };
  const requestId = String(formData.get("requestId") ?? "");
  const decision = String(formData.get("decision") ?? "");
  const rejectReason = String(formData.get("rejectReason") ?? "").trim();
  if (!requestId || !["APPROVE", "REJECT"].includes(decision)) {
    return { ok: false, error: "Yêu cầu không hợp lệ" };
  }

  try {
    const res = await reviewAdvanceCore(
      user,
      requestId,
      decision === "APPROVE" ? "APPROVE" : "REJECT",
      rejectReason
    );
    if (res.approved) {
      await notifyTelegram(
        `✅ Đề xuất tạm ứng ${res.requestNo} của ${res.purpose} — ${Math.round(res.amount).toLocaleString("vi-VN")} đ đã được Giám đốc duyệt`,
        decisionButtons("adv", res.requestId, { includeDisburse: true })
      );
    } else {
      await notifyTelegram(
        `❌ Đề xuất tạm ứng ${res.requestNo} (${Math.round(res.amount).toLocaleString("vi-VN")} đ) bị từ chối${rejectReason ? `: ${rejectReason}` : ""}`
      );
    }
    revalidateWallet();
    revalidatePath(`/projects/${res.projectId}`);
    return { ok: true };
  } catch (error) {
    if (error instanceof BusinessRuleError) return { ok: false, error: error.message };
    throw error;
  }
}

export async function disburseAdvanceAction(formData: FormData) {
  const user = await requireRole(["ACCOUNTING"]);
  if (!user) return { ok: false, error: ACCESS_DENIED_MESSAGE };
  const requestId = String(formData.get("requestId") ?? "");
  try {
    const res = await disburseAdvanceCore(user, requestId);
    await notifyTelegram(
      `🏦 Đã giải ngân ${res.requestNo} cho ${res.engineerName} — ${Math.round(res.amount).toLocaleString("vi-VN")} đ`
    );
    revalidateWallet();
    revalidatePath(`/projects/${res.projectId}`);
    return { ok: true };
  } catch (error) {
    if (error instanceof BusinessRuleError) return { ok: false, error: error.message };
    throw error;
  }
}

const claimSchema = z.object({
  projectId: z.string().min(1, "Chọn công trình"),
  categoryId: z.string().min(1, "Chọn hạng mục chi"),
  amount: z.coerce.number().positive("Số tiền phải > 0"),
  description: z.string().min(2, "Nhập nội dung chi"),
  expenseDate: z.string().optional(),
  receiptPath: z.string().optional(),
  originalReceiptPath: z.string().optional(),
  idempotencyKey: z.string().max(120).optional(),
});

export async function createExpenseClaimAction(formData: FormData) {
  const user = await requireRole(["PM_SITE", "DESIGN", "SALES"]);
  if (!user) return { ok: false, error: ACCESS_DENIED_MESSAGE };

  const parsed = claimSchema.safeParse({
    projectId: formData.get("projectId"),
    categoryId: formData.get("categoryId"),
    amount: formData.get("amount"),
    description: formData.get("description"),
    expenseDate: formData.get("expenseDate") || undefined,
    receiptPath: formData.get("receiptPath") || undefined,
    originalReceiptPath: formData.get("originalReceiptPath") || undefined,
    idempotencyKey: formData.get("idempotencyKey") || undefined,
  });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ" };
  }
  const d = parsed.data;
  if (!(await canAccessProject(user, d.projectId))) {
    return { ok: false, error: "Bạn chưa được phân công vào dự án này." };
  }
  const category = await prisma.cashCategory.findUnique({ where: { id: d.categoryId } });
  if (!category || !category.parentId) {
    return { ok: false, error: "Hạng mục chi không hợp lệ (phải là hạng mục chi tiết)" };
  }
  if (category.roleScope === "ACCOUNTING") {
    return { ok: false, error: "Hạng mục này do Kế toán ghi nhận, không dùng cho khai báo chi hiện trường" };
  }

  let receiptPath: string | null = null;
  const receipt = formData.get("receipt");
  if (receipt instanceof File && receipt.size > 0) {
    const saved = await saveUpload(receipt, "claims");
    if (saved.error) return { ok: false, error: saved.error };
    receiptPath = saved.path ?? null;
  } else if (d.receiptPath) {
    if (!isSafeUploadPath(d.receiptPath) || !(await uploadFileExists(d.receiptPath))) {
      return { ok: false, error: "Chứng từ tải lên không hợp lệ hoặc không tồn tại" };
    }
    receiptPath = d.receiptPath;
  }

  let claimExpenseDate = new Date();
  if (d.expenseDate) {
    const parsedDate = new Date(d.expenseDate);
    if (Number.isNaN(parsedDate.getTime())) {
      return { ok: false, error: "Ngày chi không hợp lệ" };
    }
    claimExpenseDate = parsedDate;
  }

  const wallet = await ensureWallet(user.id);
  let createdClaimNo = "";
  let createdClaimId = "";
  try {
    await prisma.$transaction(async (tx) => {
      if (d.idempotencyKey) {
        const key = `EXPENSE_CLAIM:${user.id}:${d.idempotencyKey}`;
        const existing = await tx.idempotencyKey.findUnique({ where: { key } });
        if (existing) {
          createdClaimId = "";
          return;
        }
        await tx.idempotencyKey.create({
          data: { key, userId: user.id, scope: "EXPENSE_CLAIM" },
        });
      }
      const claimNo = await nextDocNo(tx, "CT");
      createdClaimNo = claimNo;
      const created = await tx.expenseClaim.create({
        data: {
          claimNo,
          walletId: wallet.id,
          projectId: d.projectId,
          categoryId: category.id,
          amount: d.amount,
          description: d.description.trim(),
          expenseDate: claimExpenseDate,
          receiptPath,
          originalReceiptPath:
            d.originalReceiptPath && isSafeUploadPath(d.originalReceiptPath)
              ? d.originalReceiptPath
              : null,
          status: "PENDING",
        },
      });
      createdClaimId = created.id;
      await writeAudit(
        {
          actor: user,
          action: "EXPENSE_CLAIM_SUBMITTED",
          entityType: "EXPENSE_CLAIM",
          entityId: created.id,
          projectId: d.projectId,
          summary: `${user.name} khai báo chi ${claimNo} — ${category.name}: ${Math.round(d.amount).toLocaleString("vi-VN")} đ`,
          metadata: { claimNo, amount: d.amount, category: category.name, hasReceipt: !!receiptPath },
        },
        tx
      );
    });
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") {
      // Yêu cầu trùng lặp (gửi lại do retry/offline) — coi như đã thành công
      return { ok: true };
    }
    throw error;
  }
  if (createdClaimId) {
    await notifyTelegram(
      `🧾 Khai báo chi mới ${createdClaimNo}: ${user.name} — ${category.name} ${Math.round(d.amount).toLocaleString("vi-VN")} đ (${d.description.trim()})`,
      decisionButtons("claim", createdClaimId)
    );
  }
  revalidateWallet();
  revalidatePath(`/projects/${d.projectId}`);
  return { ok: true };
}

export async function reviewExpenseClaimAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "ACCOUNTING"]);
  if (!user) return { ok: false, error: ACCESS_DENIED_MESSAGE };
  const claimId = String(formData.get("claimId") ?? "");
  const decision = String(formData.get("decision") ?? "");
  const rejectReason = String(formData.get("rejectReason") ?? "").trim();
  if (!claimId || !["APPROVE", "REJECT"].includes(decision)) {
    return { ok: false, error: "Yêu cầu không hợp lệ" };
  }

  try {
    const res = await reviewExpenseClaimCore(
      user,
      claimId,
      decision === "APPROVE" ? "APPROVE" : "REJECT",
      rejectReason
    );
    if (res.approved) {
      await notifyTelegram(
        `✅ Phiếu chi ${res.claimNo} của ${res.engineerName} đã duyệt — ${res.categoryName} ${Math.round(res.amount).toLocaleString("vi-VN")} đ`
      );
    } else {
      await notifyTelegram(
        `❌ Phiếu chi ${res.claimNo} của ${res.engineerName} (${Math.round(res.amount).toLocaleString("vi-VN")} đ) bị từ chối${rejectReason ? `: ${rejectReason}` : ""}`
      );
    }
    revalidateWallet();
    revalidatePath(`/projects/${res.projectId}`);
    return { ok: true };
  } catch (error) {
    if (error instanceof BusinessRuleError) return { ok: false, error: error.message };
    throw error;
  }
}

export async function recordRefundAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "ACCOUNTING"]);
  if (!user) return { ok: false, error: ACCESS_DENIED_MESSAGE };
  const parsed = z
    .object({
      walletId: z.string().min(1),
      projectId: z.string().min(1),
      amount: z.coerce.number().positive("Số tiền phải > 0"),
      note: z.string().optional(),
    })
    .safeParse({
      walletId: formData.get("walletId"),
      projectId: formData.get("projectId"),
      amount: formData.get("amount"),
      note: formData.get("note") || undefined,
    });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ" };
  }
  const d = parsed.data;
  const wallet = await prisma.engineerWallet.findUnique({
    where: { id: d.walletId },
    include: { user: true },
  });
  if (!wallet) return { ok: false, error: "Không tìm thấy ví kỹ sư" };
  if (wallet.balance <= 0) return { ok: false, error: "Ví không còn số dư để hoàn ứng" };
  if (d.amount > wallet.balance) {
    return { ok: false, error: `Số tiền hoàn vượt số dư ví hiện tại (${Math.round(wallet.balance).toLocaleString("vi-VN")} đ)` };
  }
  const project = await prisma.project.findUnique({ where: { id: d.projectId }, select: { id: true } });
  if (!project) return { ok: false, error: "Dự án không tồn tại" };

  const result = await runTransaction(() =>
    prisma.$transaction(async (tx) => {
      // Khoản hoàn ứng phải gắn đúng dự án đã được giải ngân tạm ứng cho ví này (tính trong transaction chống hoàn trùng)
      const [disbursedAgg, refundedAgg] = await Promise.all([
        tx.cashAdvanceRequest.aggregate({
          _sum: { amount: true },
          where: { walletId: wallet.id, projectId: d.projectId, status: "DISBURSED" },
        }),
        tx.walletTransaction.aggregate({
          _sum: { amount: true },
          where: { walletId: wallet.id, projectId: d.projectId, type: "REFUND", voidedAt: null },
        }),
      ]);
      const disbursed = disbursedAgg._sum.amount ?? 0;
      // Giao dịch REFUND lưu amount âm → số đã hoàn = -tổng
      const refunded = -(refundedAgg._sum.amount ?? 0);
      const refundable = Math.max(0, disbursed - refunded);
      if (refundable <= 0.009) {
        throw new BusinessRuleError(
          "Ví chưa có khoản tạm ứng đã giải ngân nào cho dự án này để hoàn ứng"
        );
      }
      if (d.amount > refundable + 1) {
        throw new BusinessRuleError(
          `Số tiền hoàn vượt tạm ứng đã giải ngân cho dự án này (có thể hoàn tối đa ${Math.round(refundable).toLocaleString("vi-VN")} đ)`
        );
      }

      // Kiểm tra & trừ số dư nguyên tử để tránh 2 phiếu hoàn cùng lúc làm âm ví
      const debited = await tx.engineerWallet.updateMany({
        where: { id: wallet.id, balance: { gte: d.amount } },
        data: { balance: { decrement: d.amount } },
      });
      if (debited.count !== 1) {
        throw new BusinessRuleError("Số tiền hoàn vượt số dư ví hiện tại");
      }
      const updatedWallet = await tx.engineerWallet.findUniqueOrThrow({ where: { id: wallet.id } });
      const balanceAfter = updatedWallet.balance;
      const txnNo = await nextDocNo(tx, "WT");
      await tx.walletTransaction.create({
        data: {
          txnNo,
          walletId: wallet.id,
          type: "REFUND",
          amount: -d.amount,
          balanceAfter,
          projectId: d.projectId,
          note: d.note?.trim() || "Hoàn ứng tiền tạm ứng về công ty",
          createdBy: user.name,
        },
      });
      const paymentNo = await nextDocNo(tx, "PT");
      await tx.payment.create({
        data: {
          paymentNo,
          direction: "INBOUND_AR",
          projectId: d.projectId,
          targetType: "ENGINEER",
          targetName: wallet.user.name,
          referenceDocNo: txnNo,
          amount: d.amount,
          paymentDate: new Date(),
          notes: `Thu hoàn ứng ví kỹ sư (${txnNo})`,
        },
      });
      await writeAudit(
        {
          actor: user,
          action: "WALLET_REFUND_RECORDED",
          entityType: "WALLET",
          entityId: wallet.id,
          projectId: d.projectId,
          summary: `${user.name} ghi nhận ${wallet.user.name} hoàn ứng ${Math.round(d.amount).toLocaleString("vi-VN")} đ (${txnNo})`,
          metadata: { txnNo, paymentNo, amount: d.amount, walletId: wallet.id },
        },
        tx
      );
    })
  );
  if (!result.ok) return result;
  revalidateWallet();
  revalidatePath(`/projects/${d.projectId}`);
  return { ok: true };
}

export async function createTransferAction(formData: FormData) {
  const user = await requireRole(["PM_SITE", "DESIGN", "SALES", "DIRECTOR"]);
  if (!user) return { ok: false, error: ACCESS_DENIED_MESSAGE };
  const parsed = z
    .object({
      toUserId: z.string().min(1, "Chọn kỹ sư nhận quỹ"),
      amount: z.coerce.number().positive("Số tiền phải > 0"),
      note: z.string().optional(),
    })
    .safeParse({
      toUserId: formData.get("toUserId"),
      amount: formData.get("amount"),
      note: formData.get("note") || undefined,
    });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ" };
  }
  const d = parsed.data;
  if (d.toUserId === user.id) return { ok: false, error: "Không thể tự chuyển quỹ cho chính mình" };
  const targetUser = await prisma.user.findUnique({ where: { id: d.toUserId, isActive: true } });
  if (!targetUser) return { ok: false, error: "Không tìm thấy người nhận" };

  const fromWallet = await ensureWallet(user.id);
  const toWallet = await ensureWallet(d.toUserId);
  if (fromWallet.balance < d.amount) {
    return {
      ok: false,
      error: `Ví hiện có ${Math.round(fromWallet.balance).toLocaleString("vi-VN")} đ, không đủ chuyển`,
    };
  }

  await prisma.$transaction(async (tx) => {
    const transferNo = await nextDocNo(tx, "CQ");
    const created = await tx.walletTransfer.create({
      data: {
        transferNo,
        fromWalletId: fromWallet.id,
        toWalletId: toWallet.id,
        amount: d.amount,
        note: d.note?.trim() || null,
        status: "PENDING",
        createdBy: user.name,
      },
    });
    await writeAudit(
      {
        actor: user,
        action: "WALLET_TRANSFER_CREATED",
        entityType: "WALLET_TRANSFER",
        entityId: created.id,
        summary: `${user.name} tạo lệnh chuyển quỹ ${transferNo} cho ${targetUser.name} — ${Math.round(d.amount).toLocaleString("vi-VN")} đ`,
        metadata: { transferNo, amount: d.amount, toUserId: targetUser.id },
      },
      tx
    );
  });
  revalidateWallet();
  return { ok: true };
}

export async function acceptTransferAction(formData: FormData) {
  const user = await requireRole(["PM_SITE", "DESIGN", "SALES", "DIRECTOR", "ACCOUNTING"]);
  if (!user) return { ok: false, error: ACCESS_DENIED_MESSAGE };
  const transferId = String(formData.get("transferId") ?? "");
  const transfer = await prisma.walletTransfer.findUnique({
    where: { id: transferId },
    include: { fromWallet: true, toWallet: true },
  });
  if (!transfer) return { ok: false, error: "Không tìm thấy lệnh chuyển quỹ" };
  if (transfer.status !== "PENDING") return { ok: false, error: "Lệnh chuyển quỹ đã xử lý" };
  const canAccept = transfer.toWallet.userId === user.id || user.role === "DIRECTOR" || user.role === "ACCOUNTING";
  if (!canAccept) return { ok: false, error: "Chỉ người nhận (hoặc Giám đốc/Kế toán) được xác nhận" };

  if (transfer.fromWallet.balance < transfer.amount) {
    return { ok: false, error: "Ví người chuyển không còn đủ số dư để xác nhận" };
  }
  const result = await runTransaction(() =>
    prisma.$transaction(async (tx) => {
      // Chốt trạng thái PENDING nguyên tử: chặn bấm xác nhận 2 lần
      const claimed = await tx.walletTransfer.updateMany({
        where: { id: transfer.id, status: "PENDING" },
        data: { status: "ACCEPTED", acceptedBy: user.name, acceptedAt: new Date() },
      });
      if (claimed.count !== 1) throw new BusinessRuleError("Lệnh chuyển quỹ đã xử lý");

      const debited = await tx.engineerWallet.updateMany({
        where: { id: transfer.fromWalletId, balance: { gte: transfer.amount } },
        data: { balance: { decrement: transfer.amount } },
      });
      if (debited.count !== 1) {
        throw new BusinessRuleError("Ví người chuyển không còn đủ số dư để xác nhận");
      }
      const from = await tx.engineerWallet.findUniqueOrThrow({
        where: { id: transfer.fromWalletId },
      });
      const to = await tx.engineerWallet.update({
        where: { id: transfer.toWalletId },
        data: { balance: { increment: transfer.amount } },
      });
      const fromAfter = from.balance;
      const toAfter = to.balance;

      const outNo = await nextDocNo(tx, "WT");
      await tx.walletTransaction.create({
        data: {
          txnNo: outNo,
          walletId: from.id,
          type: "TRANSFER_OUT",
          amount: -transfer.amount,
          balanceAfter: fromAfter,
          refType: "WALLET_TRANSFER",
          refId: transfer.id,
          note: `Chuyển quỹ ${transfer.transferNo} — ${transfer.note ?? ""}`.trim(),
          createdBy: user.name,
        },
      });
      const inNo = await nextDocNo(tx, "WT");
      await tx.walletTransaction.create({
        data: {
          txnNo: inNo,
          walletId: to.id,
          type: "TRANSFER_IN",
          amount: transfer.amount,
          balanceAfter: toAfter,
          refType: "WALLET_TRANSFER",
          refId: transfer.id,
          note: `Nhận quỹ ${transfer.transferNo} — ${transfer.note ?? ""}`.trim(),
          createdBy: user.name,
        },
      });
      await writeAudit(
        {
          actor: user,
          action: "WALLET_TRANSFER_ACCEPTED",
          entityType: "WALLET_TRANSFER",
          entityId: transfer.id,
          summary: `${user.name} xác nhận lệnh chuyển quỹ ${transfer.transferNo} — ${Math.round(transfer.amount).toLocaleString("vi-VN")} đ`,
          metadata: { transferNo: transfer.transferNo, amount: transfer.amount, outNo, inNo },
        },
        tx
      );
    })
  );
  if (!result.ok) return result;
  revalidateWallet();
  return { ok: true };
}

export async function rejectTransferAction(formData: FormData) {
  const user = await requireRole(["PM_SITE", "DESIGN", "SALES", "DIRECTOR", "ACCOUNTING"]);
  if (!user) return { ok: false, error: ACCESS_DENIED_MESSAGE };
  const transferId = String(formData.get("transferId") ?? "");
  const transfer = await prisma.walletTransfer.findUnique({
    where: { id: transferId },
    include: { toWallet: true },
  });
  if (!transfer) return { ok: false, error: "Không tìm thấy lệnh chuyển quỹ" };
  if (transfer.status !== "PENDING") return { ok: false, error: "Lệnh chuyển quỹ đã xử lý" };
  const canReject = transfer.toWallet.userId === user.id || user.role === "DIRECTOR" || user.role === "ACCOUNTING";
  if (!canReject) return { ok: false, error: "Không có quyền từ chối" };
  const rejected = await prisma.walletTransfer.updateMany({
    where: { id: transfer.id, status: "PENDING" },
    data: { status: "REJECTED", acceptedBy: user.name, acceptedAt: new Date() },
  });
  if (rejected.count !== 1) return { ok: false, error: "Lệnh chuyển quỹ đã xử lý" };
  await writeAudit({
    actor: user,
    action: "WALLET_TRANSFER_REJECTED",
    entityType: "WALLET_TRANSFER",
    entityId: transfer.id,
    summary: `${user.name} từ chối lệnh chuyển quỹ ${transfer.transferNo} (${Math.round(transfer.amount).toLocaleString("vi-VN")} đ)`,
    metadata: { transferNo: transfer.transferNo, amount: transfer.amount },
  });
  revalidateWallet();
  return { ok: true };
}

export async function createCashCategoryAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "ACCOUNTING"]);
  if (!user) return { ok: false, error: ACCESS_DENIED_MESSAGE };

  const parsed = z
    .object({
      name: z.string().trim().min(2, "Tên mục chi tối thiểu 2 ký tự"),
      parentId: z.string().optional(),
      roleScope: z.enum(["FIELD", "ACCOUNTING"]).default("FIELD"),
      keywords: z.string().optional(),
      defaultLimit: z.coerce.number().min(0).default(0),
    })
    .safeParse({
      name: formData.get("name"),
      parentId: formData.get("parentId") || undefined,
      roleScope: formData.get("roleScope") || "FIELD",
      keywords: formData.get("keywords") || undefined,
      defaultLimit: formData.get("defaultLimit") || 0,
    });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu mục chi không hợp lệ" };
  }
  const d = parsed.data;
  let parent = null;
  if (d.parentId) {
    parent = await prisma.cashCategory.findUnique({ where: { id: d.parentId } });
    if (!parent) return { ok: false, error: "Không tìm thấy nhóm lớn" };
    if (parent.parentId) return { ok: false, error: "Chỉ có thể thêm mục chi con dưới nhóm lớn cấp 1" };
  }
  const duplicate = await prisma.cashCategory.findFirst({
    where: {
      name: d.name,
      parentId: parent?.id ?? null,
    },
  });
  if (duplicate) return { ok: false, error: "Mục chi này đã tồn tại trong thư viện" };

  const code = await nextDocNo(prisma, "CAT", { includeYear: false, padStart: 3 });
  const siblingCount = await prisma.cashCategory.count({
    where: { parentId: parent?.id ?? null },
  });
  await prisma.cashCategory.create({
    data: {
      code,
      name: d.name,
      parentId: parent?.id ?? null,
      roleScope: parent ? parent.roleScope : d.roleScope,
      keywords: d.keywords?.trim() || null,
      defaultLimit: d.defaultLimit,
      sortOrder: siblingCount + 1,
    },
  });
  revalidateWallet();
  return { ok: true };
}

export async function toggleCashCategoryAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "ACCOUNTING"]);
  if (!user) return { ok: false, error: ACCESS_DENIED_MESSAGE };
  const categoryId = String(formData.get("categoryId") ?? "");
  const nextActive = formData.get("nextActive") === "true";
  const category = await prisma.cashCategory.findUnique({ where: { id: categoryId } });
  if (!category) return { ok: false, error: "Không tìm thấy mục chi" };
  await prisma.cashCategory.update({ where: { id: category.id }, data: { isActive: nextActive } });
  if (!category.parentId) {
    await prisma.cashCategory.updateMany({
      where: { parentId: category.id },
      data: { isActive: nextActive },
    });
  }
  revalidateWallet();
  return { ok: true };
}

export async function createExpenseContentTemplateAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "ACCOUNTING", "PM_SITE", "DESIGN", "SALES"]);
  if (!user) return { ok: false, error: ACCESS_DENIED_MESSAGE };

  const parsed = z
    .object({
      name: z.string().trim().min(2, "Nội dung chi tối thiểu 2 ký tự"),
      categoryId: z.string().optional(),
      keywords: z.string().optional(),
      defaultAmount: z.coerce.number().min(0).default(0),
    })
    .safeParse({
      name: formData.get("name"),
      categoryId: formData.get("categoryId") || undefined,
      keywords: formData.get("keywords") || undefined,
      defaultAmount: formData.get("defaultAmount") || 0,
    });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu nội dung chi không hợp lệ" };
  }
  const d = parsed.data;
  const normalizedName = normalizeText(d.name);
  if (!normalizedName) return { ok: false, error: "Nội dung chi không hợp lệ" };

  let categoryId: string | null = null;
  if (d.categoryId) {
    const cat = await prisma.cashCategory.findUnique({ where: { id: d.categoryId } });
    if (!cat || !cat.parentId) return { ok: false, error: "Mục chi chi tiết không hợp lệ" };
    categoryId = cat.id;
  }

  const template = await prisma.expenseContentTemplate.upsert({
    where: { normalizedName },
    update: {
      name: d.name,
      categoryId,
      keywords: d.keywords?.trim() || null,
      defaultAmount: d.defaultAmount,
      isActive: true,
    },
    create: {
      name: d.name,
      normalizedName,
      categoryId,
      keywords: d.keywords?.trim() || null,
      defaultAmount: d.defaultAmount,
      createdBy: user.name,
    },
  });
  revalidateWallet();
  return {
    ok: true,
    template: {
      id: template.id,
      name: template.name,
      normalizedName: template.normalizedName,
      categoryId: template.categoryId,
      keywords: template.keywords,
      defaultAmount: template.defaultAmount,
      isActive: template.isActive,
    },
  };
}

export async function toggleExpenseContentTemplateAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "ACCOUNTING"]);
  if (!user) return { ok: false, error: ACCESS_DENIED_MESSAGE };
  const templateId = String(formData.get("templateId") ?? "");
  const nextActive = formData.get("nextActive") === "true";
  const tpl = await prisma.expenseContentTemplate.findUnique({ where: { id: templateId } });
  if (!tpl) return { ok: false, error: "Không tìm thấy nội dung chi" };
  await prisma.expenseContentTemplate.update({
    where: { id: tpl.id },
    data: { isActive: nextActive },
  });
  revalidateWallet();
  return { ok: true };
}

export async function setWalletLimitAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "ACCOUNTING"]);
  if (!user) return { ok: false, error: ACCESS_DENIED_MESSAGE };
  const parsed = z
    .object({
      walletId: z.string().min(1),
      advanceLimit: z.coerce.number().min(0),
    })
    .safeParse({
      walletId: formData.get("walletId"),
      advanceLimit: formData.get("advanceLimit"),
    });
  if (!parsed.success) return { ok: false, error: "Hạn mức không hợp lệ" };
  await prisma.engineerWallet.update({
    where: { id: parsed.data.walletId },
    data: { advanceLimit: parsed.data.advanceLimit },
  });
  revalidateWallet();
  return { ok: true };
}

function parseBulkIds(idsJson: string): string[] {
  try {
    const raw = JSON.parse(idsJson) as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.filter((id): id is string => typeof id === "string" && id.length > 0).slice(0, 100);
  } catch {
    return [];
  }
}

async function runBulkAction(
  ids: string[],
  handler: (id: string) => Promise<{ ok: boolean; error?: string }>,
  label: string
) {
  if (ids.length === 0) return { ok: false as const, error: "Chưa chọn dòng nào" };
  let success = 0;
  const errors: string[] = [];
  for (const id of ids) {
    const res = await handler(id);
    if (res.ok) success++;
    else if (res.error) errors.push(res.error);
  }
  if (success === 0) {
    return { ok: false as const, error: errors[0] ?? `Không ${label} được dòng nào` };
  }
  return {
    ok: true as const,
    message: `Đã ${label} ${success}/${ids.length} dòng${errors.length > 0 ? ` (${errors.length} bỏ qua)` : ""}`,
  };
}

export async function bulkReviewExpenseClaimsAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "ACCOUNTING"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const decision = String(formData.get("decision") ?? "");
  if (decision !== "APPROVE" && decision !== "REJECT") {
    return { ok: false as const, error: "Quyết định không hợp lệ" };
  }
  const ids = parseBulkIds(String(formData.get("idsJson") ?? ""));
  return runBulkAction(
    ids,
    (id) => {
      const fd = new FormData();
      fd.set("claimId", id);
      fd.set("decision", decision);
      return reviewExpenseClaimAction(fd);
    },
    decision === "APPROVE" ? "duyệt phiếu chi" : "từ chối phiếu chi"
  );
}

export async function bulkReviewAdvancesAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const decision = String(formData.get("decision") ?? "");
  if (decision !== "APPROVE" && decision !== "REJECT") {
    return { ok: false as const, error: "Quyết định không hợp lệ" };
  }
  const ids = parseBulkIds(String(formData.get("idsJson") ?? ""));
  return runBulkAction(
    ids,
    (id) => {
      const fd = new FormData();
      fd.set("requestId", id);
      fd.set("decision", decision);
      return reviewAdvanceAction(fd);
    },
    decision === "APPROVE" ? "duyệt tạm ứng" : "từ chối tạm ứng"
  );
}

export async function bulkDisburseAdvancesAction(formData: FormData) {
  const user = await requireRole(["ACCOUNTING"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const ids = parseBulkIds(String(formData.get("idsJson") ?? ""));
  return runBulkAction(
    ids,
    async (id) => {
      const fd = new FormData();
      fd.set("requestId", id);
      const res = await disburseAdvanceAction(fd);
      return { ok: res.ok, error: res.error };
    },
    "giải ngân tạm ứng"
  );
}

export async function bulkAcceptTransfersAction(formData: FormData) {
  const user = await requireRole(["PM_SITE", "DESIGN", "SALES", "DIRECTOR", "ACCOUNTING"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const ids = parseBulkIds(String(formData.get("idsJson") ?? ""));
  return runBulkAction(
    ids,
    (id) => {
      const fd = new FormData();
      fd.set("transferId", id);
      return acceptTransferAction(fd);
    },
    "xác nhận chuyển quỹ"
  );
}

export async function bulkRejectTransfersAction(formData: FormData) {
  const user = await requireRole(["PM_SITE", "DESIGN", "SALES", "DIRECTOR", "ACCOUNTING"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const ids = parseBulkIds(String(formData.get("idsJson") ?? ""));
  return runBulkAction(
    ids,
    (id) => {
      const fd = new FormData();
      fd.set("transferId", id);
      return rejectTransferAction(fd);
    },
    "từ chối chuyển quỹ"
  );
}

export async function voidWalletTransactionAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "ACCOUNTING"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { ok: false as const, error: "Thiếu giao dịch ví cần huỷ" };
  let reversalNo = "";
  let voidedTxnNo = "";
  let affectedProjectId: string | null = null;
  try {
    await prisma.$transaction(async (tx) => {
      const txn = await tx.walletTransaction.findUnique({
        where: { id },
        include: { wallet: { include: { user: { select: { name: true } } } } },
      });
      if (!txn) throw new Error("Không tìm thấy giao dịch ví");
      if (txn.voidedAt) throw new Error("Giao dịch này đã được huỷ trước đó");
      if (txn.refType === "VOID") {
        throw new Error("Không thể huỷ bút toán hoàn tác giao dịch.");
      }

      const claimed = await tx.walletTransaction.updateMany({
        where: { id: txn.id, voidedAt: null },
        data: { voidedAt: new Date(), voidedBy: user.name },
      });
      if (claimed.count !== 1) throw new Error("Giao dịch vừa được xử lý bởi người khác");

      // Nếu hoàn tác làm giảm ví (txn.amount > 0), kiểm tra số dư nguyên tử trong DB
      const walletUpdate = await tx.engineerWallet.updateMany({
        where: {
          id: txn.walletId,
          ...(txn.amount > 0 ? { balance: { gte: txn.amount } } : {}),
        },
        data: { balance: { decrement: txn.amount } },
      });
      if (walletUpdate.count !== 1) {
        throw new Error(
          `Số dư ví ${txn.wallet.user.name} không đủ để hoàn tác giao dịch ${txn.txnNo} (${Math.round(txn.amount).toLocaleString("vi-VN")} đ).`
        );
      }
      const updatedWallet = await tx.engineerWallet.findUniqueOrThrow({ where: { id: txn.walletId } });
      reversalNo = await nextDocNo(tx, "WT");
      await tx.walletTransaction.create({
        data: {
          txnNo: reversalNo,
          walletId: txn.walletId,
          type: "ADJUSTMENT",
          amount: -txn.amount,
          balanceAfter: updatedWallet.balance,
          projectId: txn.projectId,
          refType: "VOID",
          refId: txn.id,
          note: `Hoàn tác giao dịch ${txn.txnNo}${txn.note ? ` — ${txn.note}` : ""}`,
          createdBy: user.name,
        },
      });

      // Đồng bộ chứng từ gốc để P&L, dòng tiền và số dư ví khớp nhau
      if (txn.refType === "EXPENSE_CLAIM" && txn.refId) {
        const claim = await tx.expenseClaim.findUnique({ where: { id: txn.refId } });
        if (claim) {
          await tx.expenseClaim.update({
            where: { id: claim.id },
            data: {
              status: "REJECTED",
              rejectReason: `Đã huỷ giao dịch ví ${txn.txnNo} (${reversalNo})`,
              projectExpenseId: null,
            },
          });
          if (claim.projectExpenseId) {
            await tx.projectExpense.deleteMany({ where: { id: claim.projectExpenseId } });
          }
        }
      } else if (txn.refType === "ADVANCE_REQUEST" && txn.refId) {
        const adv = await tx.cashAdvanceRequest.findUnique({ where: { id: txn.refId } });
        if (adv) {
          const paymentWhere = {
            referenceDocNo: adv.requestNo,
            direction: "OUTBOUND_AP",
            targetType: "ENGINEER",
            projectId: adv.projectId,
          };
          const reconciled = await tx.payment.count({
            where: { ...paymentWhere, reconciledAt: { not: null } },
          });
          if (reconciled > 0) {
            throw new Error(
              `Phiếu chi tạm ứng ${adv.requestNo} đã đối chiếu ngân hàng — hãy bỏ đối chiếu trước khi huỷ.`
            );
          }
          await tx.payment.deleteMany({ where: paymentWhere });
          await tx.cashAdvanceRequest.update({
            where: { id: adv.id },
            data: { status: "APPROVED", disbursedBy: null, disbursedAt: null },
          });
        }
      } else if (txn.type === "REFUND" && txn.projectId) {
        const paymentWhere = {
          referenceDocNo: txn.txnNo,
          direction: "INBOUND_AR",
          targetType: "ENGINEER",
          projectId: txn.projectId,
        };
        const reconciled = await tx.payment.count({
          where: { ...paymentWhere, reconciledAt: { not: null } },
        });
        if (reconciled > 0) {
          throw new Error(
            `Phiếu thu hoàn ứng ${txn.txnNo} đã đối chiếu ngân hàng — hãy bỏ đối chiếu trước khi huỷ.`
          );
        }
        await tx.payment.deleteMany({ where: paymentWhere });
      } else if (txn.refType === "WALLET_TRANSFER" && txn.refId) {
        // Hoàn tác đồng thời vế đối ứng của lệnh chuyển quỹ ngang
        const peer = await tx.walletTransaction.findFirst({
          where: {
            refType: "WALLET_TRANSFER",
            refId: txn.refId,
            id: { not: txn.id },
            voidedAt: null,
          },
          include: { wallet: { include: { user: { select: { name: true } } } } },
        });
        if (peer) {
          const peerClaim = await tx.walletTransaction.updateMany({
            where: { id: peer.id, voidedAt: null },
            data: { voidedAt: new Date(), voidedBy: user.name },
          });
          if (peerClaim.count !== 1) throw new Error("Giao dịch chuyển quỹ đối ứng vừa được xử lý");
          const peerWalletUpdate = await tx.engineerWallet.updateMany({
            where: {
              id: peer.walletId,
              ...(peer.amount > 0 ? { balance: { gte: peer.amount } } : {}),
            },
            data: { balance: { decrement: peer.amount } },
          });
          if (peerWalletUpdate.count !== 1) {
            throw new Error(
              `Ví đối ứng (${peer.wallet.user.name}) không đủ số dư để hoàn tác lệnh chuyển quỹ.`
            );
          }
          const updatedPeer = await tx.engineerWallet.findUniqueOrThrow({ where: { id: peer.walletId } });
          const peerReversalNo = await nextDocNo(tx, "WT");
          await tx.walletTransaction.create({
            data: {
              txnNo: peerReversalNo,
              walletId: peer.walletId,
              type: "ADJUSTMENT",
              amount: -peer.amount,
              balanceAfter: updatedPeer.balance,
              projectId: peer.projectId,
              refType: "VOID",
              refId: peer.id,
              note: `Hoàn tác chuyển quỹ đối ứng ${peer.txnNo}`,
              createdBy: user.name,
            },
          });
        }
        await tx.walletTransfer.updateMany({
          where: { id: txn.refId, status: "ACCEPTED" },
          data: { status: "REJECTED" },
        });
      }

      voidedTxnNo = txn.txnNo;
      affectedProjectId = txn.projectId;
      await writeAudit(
        {
          actor: user,
          action: "WALLET_TRANSACTION_VOIDED",
          entityType: "WALLET_TRANSACTION",
          entityId: txn.id,
          projectId: txn.projectId,
          summary: `${user.name} huỷ giao dịch ví ${txn.txnNo} (${txn.amount >= 0 ? "+" : "−"}${Math.abs(Math.round(txn.amount)).toLocaleString("vi-VN")} đ) của ${txn.wallet.user.name} — tạo bút toán hoàn tác ${reversalNo}`,
          metadata: { txnNo: txn.txnNo, reversalNo, amount: txn.amount, walletId: txn.walletId },
        },
        tx
      );
    });
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Không huỷ được giao dịch ví" };
  }
  revalidatePath("/wallet");
  revalidatePath("/");
  revalidatePath("/m/vi");
  revalidatePath("/reports");
  if (affectedProjectId) revalidatePath(`/projects/${affectedProjectId}`);
  return { ok: true as const, message: `Đã huỷ giao dịch ${voidedTxnNo} — bút toán hoàn tác ${reversalNo}` };
}
