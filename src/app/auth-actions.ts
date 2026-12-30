"use server";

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

// Chống dò mật khẩu: tối đa 5 lần sai / email trong 10 phút (in-memory, đủ cho 1 VPS)
const MAX_FAILURES = 5;
const LOCK_MS = 10 * 60 * 1000;
const loginAttempts = new Map<string, { failures: number; lockedUntil: number }>();

function lockedMinutes(email: string): number {
  const entry = loginAttempts.get(email);
  if (!entry) return 0;
  if (entry.lockedUntil > Date.now()) {
    return Math.ceil((entry.lockedUntil - Date.now()) / 60000);
  }
  return 0;
}

function recordFailure(email: string): void {
  const now = Date.now();
  const entry = loginAttempts.get(email) ?? { failures: 0, lockedUntil: 0 };
  entry.failures += 1;
  if (entry.failures >= MAX_FAILURES) {
    entry.lockedUntil = now + LOCK_MS;
    entry.failures = 0;
  }
  loginAttempts.set(email, entry);
  if (loginAttempts.size > 2000) {
    for (const [key, value] of loginAttempts) {
      if (value.lockedUntil > 0 && value.lockedUntil < now) loginAttempts.delete(key);
    }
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
  const wait = lockedMinutes(email);
  if (wait > 0) {
    return { error: `Đăng nhập sai quá nhiều lần. Vui lòng thử lại sau ${wait} phút.` };
  }

  const user = await prisma.user.findUnique({ where: { email } });

  if (
    !user ||
    !user.isActive ||
    !verifyPassword(parsed.data.password, user.passwordHash)
  ) {
    recordFailure(email);
    return { error: "Email hoặc mật khẩu không đúng" };
  }

  loginAttempts.delete(email);
  await createSession(user.id, user.sessionVersion);
  const next = parsed.data.next;
  const target = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
  redirect(target);
}

export async function logoutAction(): Promise<void> {
  await deleteSession();
  redirect("/login");
}
