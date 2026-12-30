import { prisma } from "@/lib/db";
import { notifyRoles } from "@/lib/notifications";

const LOOKAHEAD_DAYS = 30;

export interface MaintenanceReminderResult {
  scanned: number;
  due: number;
  notified: number;
}

/**
 * Quét các hợp đồng bảo trì có nextPmDate trong vòng 30 ngày tới và tạo thông báo in-app.
 * dedupeKey theo (warrantyRecordId, ngày đến hạn) nên chạy lại nhiều lần không bị trùng.
 */
export async function runMaintenanceReminderScan(now = new Date()): Promise<MaintenanceReminderResult> {
  const horizon = new Date(now.getTime() + LOOKAHEAD_DAYS * 86400000);
  const records = await prisma.warrantyRecord.findMany({
    where: {
      maintenanceFrequency: { not: "NONE" },
      nextPmDate: { not: null, lte: horizon },
    },
    include: {
      project: { select: { code: true, name: true } },
      contract: { select: { contractNo: true } },
    },
  });
  let notified = 0;
  for (const record of records) {
    if (!record.nextPmDate) continue;
    const dueDate = record.nextPmDate.toISOString().slice(0, 10);
    const overdue = record.nextPmDate.getTime() < now.getTime();
    await notifyRoles(["DIRECTOR", "PM_SITE", "OM_TECH"], {
      title: overdue
        ? `Bảo trì quá hạn — ${record.project.code}`
        : `Sắp đến hạn bảo trì — ${record.project.code}`,
      message: `${record.project.name} (HĐ ${record.contract.contractNo}): lịch bảo trì ${record.maintenanceFrequency === "MONTHLY" ? "hàng tháng" : "hàng quý"} đến hạn ngày ${dueDate}.`,
      link: `/warranty?project=${encodeURIComponent(record.project.code)}`,
      level: overdue ? "DANGER" : "WARNING",
      dedupeKey: `PM_REMINDER:${record.id}:${dueDate}`,
    });
    notified += 1;
  }
  return { scanned: records.length, due: records.length, notified };
}
