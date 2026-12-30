import type { Prisma } from "@prisma/client";
import { writeAudit, type AuditActor } from "@/lib/audit";
import { prisma } from "@/lib/db";

type Db = Prisma.TransactionClient | typeof prisma;

/**
 * Khi ký Biên bản bàn giao (HANDOVER) được duyệt, tự động tạo hồ sơ bảo hành
 * cho hợp đồng chính của dự án (chống trùng theo handoverFormId).
 */
export async function ensureWarrantyFromHandover(
  db: Db,
  params: {
    formId: string;
    formNo: string;
    projectId: string;
    actor: AuditActor;
    approvedAt?: Date;
  }
): Promise<string | null> {
  const existing = await db.warrantyRecord.findUnique({
    where: { handoverFormId: params.formId },
    include: { contract: { select: { contractNo: true } } },
  });
  if (existing) return existing.contract.contractNo;

  const contract = await db.contract.findFirst({
    where: { projectId: params.projectId, status: { not: "TERMINATED" } },
    orderBy: { createdAt: "asc" },
  });
  if (!contract) return null;

  const start = params.approvedAt ?? new Date();
  const endDate = new Date(start);
  endDate.setMonth(endDate.getMonth() + Math.max(1, contract.warrantyMonths));
  const nextPmDate = new Date(start);
  nextPmDate.setMonth(nextPmDate.getMonth() + 3);

  const created = await db.warrantyRecord.create({
    data: {
      projectId: params.projectId,
      contractId: contract.id,
      handoverFormId: params.formId,
      startDate: start,
      endDate,
      maintenanceFrequency: "QUARTERLY",
      nextPmDate,
    },
  });

  await writeAudit(
    {
      actor: params.actor,
      action: "WARRANTY_AUTO_CREATED_FROM_HANDOVER",
      entityType: "WARRANTY_RECORD",
      entityId: created.id,
      projectId: params.projectId,
      summary: `${params.actor.name} ký biên bản bàn giao ${params.formNo} → tự động sinh hồ sơ bảo hành HĐ ${contract.contractNo} (${start.toLocaleDateString("vi-VN")} → ${endDate.toLocaleDateString("vi-VN")}, định kỳ quý)`,
      metadata: { handoverFormId: params.formId, formNo: params.formNo, contractNo: contract.contractNo },
    },
    db
  );
  return contract.contractNo;
}
