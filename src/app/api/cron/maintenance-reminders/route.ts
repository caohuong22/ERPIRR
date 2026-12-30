import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { runMaintenanceReminderScan } from "@/lib/maintenance-reminders";

export const dynamic = "force-dynamic";

function safeSecretEqual(actual: string, expected: string): boolean {
  const a = Buffer.from(actual);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Cron endpoint nhắc bảo trì: gọi định kỳ hằng ngày (VD cron: 0 1 * * *).
 * Bảo vệ bằng header Authorization: Bearer <CRON_SECRET>, hoặc phiên DIRECTOR/PM_SITE/OM_TECH.
 */
async function handle(request: Request) {
  const secret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization") ?? "";
  let authorized = false;
  if (secret && safeSecretEqual(authHeader, `Bearer ${secret}`)) {
    authorized = true;
  } else {
    const session = await getSession();
    if (
      session &&
      ["DIRECTOR", "PM_SITE", "OM_TECH"].includes(session.user.role)
    ) {
      authorized = true;
    }
  }
  if (!authorized) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  const result = await runMaintenanceReminderScan();
  return NextResponse.json({ ok: true, ...result });
}

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}
