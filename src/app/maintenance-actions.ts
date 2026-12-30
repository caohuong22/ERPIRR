"use server";

import { revalidatePath } from "next/cache";
import { ACCESS_DENIED_MESSAGE, requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { runMaintenanceReminderScan } from "@/lib/maintenance-reminders";

export async function runMaintenanceRemindersAction() {
  const user = await requireRole(["DIRECTOR", "PM_SITE", "OM_TECH"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const result = await runMaintenanceReminderScan();
  await writeAudit({
    actor: user,
    action: "MAINTENANCE_REMINDERS_SCANNED",
    entityType: "WARRANTY_RECORD",
    entityId: null,
    summary: `${user.name} quét nhắc bảo trì: ${result.due} hợp đồng đến hạn trong 30 ngày`,
    metadata: { ...result },
  });
  revalidatePath("/warranty");
  revalidatePath("/notifications");
  revalidatePath("/", "layout");
  if (result.due === 0) {
    return { ok: true as const, message: "Không có lịch bảo trì nào đến hạn trong 30 ngày tới." };
  }
  return {
    ok: true as const,
    message: `Đã tạo nhắc nhở cho ${result.due} hợp đồng bảo trì đến hạn trong 30 ngày (không trùng lặp khi chạy lại).`,
  };
}
