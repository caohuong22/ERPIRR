import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import type { Role } from "@/lib/roles";

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: Role;
}

const SESSION_COOKIE = "erpirr_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function sessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("SESSION_SECRET is required in production");
    }
    return "erpirr-dev-secret-change-me-in-production";
  }
  if (process.env.NODE_ENV === "production" && secret.length < 32) {
    throw new Error("SESSION_SECRET must be at least 32 characters in production");
  }
  return secret;
}

function sign(data: string): string {
  return createHmac("sha256", sessionSecret()).update(data).digest("base64url");
}

function createToken(userId: string, sessionVersion: number): string {
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, sv: sessionVersion, exp: Date.now() + SESSION_TTL_MS })
  ).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

function verifyToken(token: string): { uid: string; sv: number } | null {
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;

  const expected = Buffer.from(sign(payload));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    ) as { uid?: unknown; sv?: unknown; exp?: unknown };
    if (
      typeof parsed.uid !== "string" ||
      typeof parsed.sv !== "number" ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }
    if (parsed.exp < Date.now()) return null;
    return { uid: parsed.uid, sv: parsed.sv };
  } catch {
    return null;
  }
}

export async function createSession(userId: string, sessionVersion = 0): Promise<void> {
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, createToken(userId, sessionVersion), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.SESSION_COOKIE_SECURE === "true",
    path: "/",
    expires: expiresAt,
  });
}

export async function deleteSession(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
}

export async function getSession(): Promise<{ user: SessionUser } | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const verified = verifyToken(token);
  if (!verified) return null;

  const user = await prisma.user.findUnique({
    where: { id: verified.uid },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
      sessionVersion: true,
    },
  });
  // Phiên cũ (sessionVersion khác) bị vô hiệu hóa khi đổi mật khẩu hoặc khóa tài khoản
  if (!user || !user.isActive || user.sessionVersion !== verified.sv) return null;

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role as Role,
    },
  };
}

/**
 * Kiểm tra phiên đăng nhập + vai trò. Trả về thông tin user nếu hợp lệ, ngược lại null.
 * Dùng ở đầu mỗi Server Action để chặn truy cập trái quyền.
 */
export async function requireRole(allowed: readonly Role[]): Promise<SessionUser | null> {
  const session = await getSession();
  if (!session) return null;
  if (!allowed.includes(session.user.role)) return null;
  return session.user;
}

export const ACCESS_DENIED_MESSAGE =
  "Bạn không có quyền thực hiện thao tác này với vai trò hiện tại.";
