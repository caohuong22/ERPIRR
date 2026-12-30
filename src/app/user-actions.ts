"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ACCESS_DENIED_MESSAGE, requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { ROLES } from "@/lib/roles";

export interface UserActionResult {
  ok: boolean;
  error?: string;
  message?: string;
  mode?: "deleted" | "deactivated";
}

function revalidateStaffPaths() {
  revalidatePath("/staff");
  revalidatePath("/");
  revalidatePath("/projects");
  revalidatePath("/workforce");
  revalidatePath("/wallet");
}

const emailSchema = z.string().trim().min(1, "Nhập email đăng nhập").email("Email không hợp lệ");

const createUserSchema = z.object({
  name: z.string().trim().min(2, "Nhập họ tên nhân viên").max(120, "Họ tên tối đa 120 ký tự"),
  email: emailSchema,
  role: z.enum(ROLES),
  password: z.string().min(8, "Mật khẩu tối thiểu 8 ký tự").max(200),
});

const updateUserSchema = z.object({
  id: z.string().trim().min(1, "Thiếu nhân viên cần sửa"),
  name: z.string().trim().min(2, "Nhập họ tên nhân viên").max(120, "Họ tên tối đa 120 ký tự"),
  email: emailSchema,
  role: z.enum(ROLES),
  newPassword: z.string().max(200).optional(),
});

function userSnapshot(u: {
  name: string;
  email: string;
  role: string;
  isActive: boolean;
}) {
  return { name: u.name, email: u.email, role: u.role, isActive: u.isActive };
}

export async function createUserAction(formData: FormData): Promise<UserActionResult> {
  const actor = await requireRole(["DIRECTOR"]);
  if (!actor) return { ok: false, error: ACCESS_DENIED_MESSAGE };

  const parsed = createUserSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    role: formData.get("role"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu nhân viên không hợp lệ" };
  }

  const d = parsed.data;
  const email = d.email.toLowerCase();

  const duplicate = await prisma.user.findUnique({ where: { email } });
  if (duplicate) {
    return { ok: false, error: "Email này đã được dùng cho một tài khoản khác." };
  }

  const created = await prisma.user.create({
    data: {
      name: d.name,
      email,
      role: d.role,
      passwordHash: hashPassword(d.password),
      isActive: true,
    },
  });

  await writeAudit({
    actor,
    action: "USER_CREATED",
    entityType: "USER",
    entityId: created.id,
    summary: `${actor.name} thêm nhân viên ${created.name} (${created.email}) — vai trò ${created.role}`,
    metadata: { ...userSnapshot(created) },
  });

  revalidateStaffPaths();
  return { ok: true, message: `Đã thêm nhân viên ${created.name}.` };
}

export async function updateUserAction(formData: FormData): Promise<UserActionResult> {
  const actor = await requireRole(["DIRECTOR"]);
  if (!actor) return { ok: false, error: ACCESS_DENIED_MESSAGE };

  const parsed = updateUserSchema.safeParse({
    id: formData.get("id"),
    name: formData.get("name"),
    email: formData.get("email"),
    role: formData.get("role"),
    newPassword: formData.get("newPassword") ? String(formData.get("newPassword")) : undefined,
  });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu nhân viên không hợp lệ" };
  }

  const d = parsed.data;
  if (d.newPassword && d.newPassword.length < 8) {
    return { ok: false, error: "Mật khẩu mới tối thiểu 8 ký tự" };
  }

  const existing = await prisma.user.findUnique({ where: { id: d.id } });
  if (!existing) {
    return { ok: false, error: "Không tìm thấy nhân viên" };
  }

  if (existing.id === actor.id && d.role !== existing.role) {
    return { ok: false, error: "Không thể tự đổi vai trò của chính mình." };
  }

  const email = d.email.toLowerCase();
  if (email !== existing.email) {
    const duplicate = await prisma.user.findUnique({ where: { email } });
    if (duplicate && duplicate.id !== existing.id) {
      return { ok: false, error: "Email này đã được dùng cho một tài khoản khác." };
    }
  }

  const passwordChanged = Boolean(d.newPassword);
  const updated = await prisma.user.update({
    where: { id: existing.id },
    data: {
      name: d.name,
      email,
      role: d.role,
      ...(passwordChanged
        ? { passwordHash: hashPassword(d.newPassword!), sessionVersion: { increment: 1 } }
        : {}),
    },
  });

  await writeAudit({
    actor,
    action: "USER_UPDATED",
    entityType: "USER",
    entityId: updated.id,
    summary: `${actor.name} cập nhật nhân viên ${updated.name} (${updated.email})${passwordChanged ? " — đổi mật khẩu" : ""}`,
    metadata: {
      before: userSnapshot(existing),
      after: userSnapshot(updated),
      passwordChanged,
    },
  });

  revalidateStaffPaths();
  return {
    ok: true,
    message: `Đã cập nhật nhân viên ${updated.name}.${passwordChanged ? " Mật khẩu đã được đổi (các phiên đăng nhập cũ bị đăng xuất)." : ""}`,
  };
}

export async function toggleUserActiveAction(formData: FormData): Promise<UserActionResult> {
  const actor = await requireRole(["DIRECTOR"]);
  if (!actor) return { ok: false, error: ACCESS_DENIED_MESSAGE };

  const id = String(formData.get("id") ?? "").trim();
  const nextActive =
    formData.get("nextActive") === "true" || formData.get("nextActive") === "on";
  if (!id) return { ok: false, error: "Thiếu nhân viên cần cập nhật" };
  if (id === actor.id) {
    return { ok: false, error: "Không thể tự khoá tài khoản của chính mình." };
  }

  const existing = await prisma.user.findUnique({ where: { id } });
  if (!existing) return { ok: false, error: "Không tìm thấy nhân viên" };

  await prisma.user.update({
    where: { id },
    data: {
      isActive: nextActive,
      ...(nextActive ? {} : { sessionVersion: { increment: 1 } }),
    },
  });

  await writeAudit({
    actor,
    action: nextActive ? "USER_ACTIVATED" : "USER_DEACTIVATED",
    entityType: "USER",
    entityId: existing.id,
    summary: `${actor.name} ${nextActive ? "kích hoạt" : "tạm ngưng"} nhân viên ${existing.name} (${existing.email})`,
    metadata: { ...userSnapshot(existing), isActive: nextActive },
  });

  revalidateStaffPaths();
  return {
    ok: true,
    message: nextActive
      ? `Đã kích hoạt lại ${existing.name}.`
      : `Đã tạm ngưng ${existing.name} — tài khoản không thể đăng nhập.`,
  };
}

export async function deleteUserAction(formData: FormData): Promise<UserActionResult> {
  const actor = await requireRole(["DIRECTOR"]);
  if (!actor) return { ok: false, error: ACCESS_DENIED_MESSAGE };

  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { ok: false, error: "Thiếu nhân viên cần xoá" };
  if (id === actor.id) {
    return { ok: false, error: "Không thể xoá tài khoản của chính mình." };
  }

  const existing = await prisma.user.findUnique({
    where: { id },
    include: {
      wallet: {
        select: {
          _count: {
            select: {
              transactions: true,
              advanceRequests: true,
              expenseClaims: true,
              transfersOut: true,
              transfersIn: true,
            },
          },
        },
      },
    },
  });
  if (!existing) return { ok: false, error: "Không tìm thấy nhân viên" };

  const walletCounts = existing.wallet?._count;
  const hasFinancialHistory =
    !!walletCounts &&
    (walletCounts.transactions > 0 ||
      walletCounts.advanceRequests > 0 ||
      walletCounts.expenseClaims > 0 ||
      walletCounts.transfersOut > 0 ||
      walletCounts.transfersIn > 0);

  if (hasFinancialHistory) {
    // Không xoá cứng để giữ chứng từ ví tạm ứng → chuyển sang vô hiệu hoá
    await prisma.user.update({
      where: { id },
      data: { isActive: false, sessionVersion: { increment: 1 } },
    });
    await writeAudit({
      actor,
      action: "USER_DEACTIVATED",
      entityType: "USER",
      entityId: existing.id,
      summary: `${actor.name} không thể xoá ${existing.name} (${existing.email}) do đã có dữ liệu ví tạm ứng → chuyển sang tạm ngưng`,
      metadata: { ...userSnapshot(existing), reason: "HAS_WALLET_HISTORY" },
    });
    revalidateStaffPaths();
    return {
      ok: true,
      mode: "deactivated",
      message: `${existing.name} đã có dữ liệu ví tạm ứng nên không xoá cứng được — tài khoản đã được chuyển sang Tạm ngưng (mất quyền đăng nhập).`,
    };
  }

  await prisma.user.delete({ where: { id } });
  await writeAudit({
    actor,
    action: "USER_DELETED",
    entityType: "USER",
    entityId: id,
    summary: `${actor.name} xoá nhân viên ${existing.name} (${existing.email})`,
    metadata: { ...userSnapshot(existing) },
  });

  revalidateStaffPaths();
  return { ok: true, mode: "deleted", message: `Đã xoá nhân viên ${existing.name}.` };
}
