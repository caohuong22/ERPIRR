"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createSession, deleteSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { verifyPassword } from "@/lib/password";

export interface LoginState {
  error: string | null;
}

const loginSchema = z.object({
  email: z.string().trim().email("Email không hợp lệ"),
  password: z.string().min(1, "Vui lòng nhập mật khẩu"),
  next: z.string().optional(),
});

// Chống dò mật khẩu: giới hạn theo cặp IP+email (5 lần/10 phút) và theo IP (25 lần/10 phút)
// để tránh kẻ tấn công từ IP khác khóa tạm tài khoản đã biết email (in-memory, 1 VPS).
const MAX_EMAIL_IP_FAILURES = 5;
const MAX_IP_FAILURES = 25;
const LOCK_MS = 10 * 60 * 1000;
const loginAttempts = new Map<string, { failures: number; lockedUntil: number }>();

function lockedMinutes(key: string): number {
  const entry = loginAttempts.get(key);
  if (!entry) return 0;
  if (entry.lockedUntil > Date.now()) {
    return Math.ceil((entry.lockedUntil - Date.now()) / 60000);
  }
  return 0;
}

function recordFailure(key: string, maxFailures: number): void {
  const now = Date.now();
  const entry = loginAttempts.get(key) ?? { failures: 0, lockedUntil: 0 };
  entry.failures += 1;
  if (entry.failures >= maxFailures) {
    entry.lockedUntil = now + LOCK_MS;
    entry.failures = 0;
  }
  loginAttempts.set(key, entry);
  if (loginAttempts.size > 4000) {
    for (const [k, value] of loginAttempts) {
      if (value.lockedUntil > 0 && value.lockedUntil < now) loginAttempts.delete(k);
    }
  }
}

async function clientIp(): Promise<string> {
  try {
    const hdrs = await headers();
    const forwarded = hdrs.get("x-forwarded-for");
    if (forwarded) return forwarded.split(",")[0].trim() || "unknown";
    return hdrs.get("x-real-ip")?.trim() || "unknown";
  } catch {
    return "unknown";
  }
}

export async function loginAction(
  _prevState: LoginState,
  formData: FormData
): Promise<LoginState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    next: formData.get("next") || undefined,
  });

  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Thông tin đăng nhập không hợp lệ",
    };
  }

  const email = parsed.data.email.toLowerCase();
  const ip = await clientIp();
  const pairKey = `ei:${ip}:${email}`;
  const ipKey = `ip:${ip}`;
  const wait = Math.max(lockedMinutes(pairKey), lockedMinutes(ipKey));
  if (wait > 0) {
    return { error: `Đăng nhập sai quá nhiều lần. Vui lòng thử lại sau ${wait} phút.` };
  }

  const user = await prisma.user.findUnique({ where: { email } });

  if (
    !user ||
    !user.isActive ||
    !verifyPassword(parsed.data.password, user.passwordHash)
  ) {
    recordFailure(pairKey, MAX_EMAIL_IP_FAILURES);
    recordFailure(ipKey, MAX_IP_FAILURES);
    return { error: "Email hoặc mật khẩu không đúng" };
  }

  loginAttempts.delete(pairKey);
  await createSession(user.id, user.sessionVersion);
  const next = parsed.data.next;
  const target =
    next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\")
      ? next
      : "/";
  redirect(target);
}

export async function logoutAction(): Promise<void> {
  await deleteSession();
  redirect("/login");
}
