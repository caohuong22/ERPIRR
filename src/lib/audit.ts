import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";

export interface AuditActor {
  id: string;
  name: string;
  role: string;
}

export interface AuditEntryInput {
  actor: AuditActor | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  projectId?: string | null;
  summary: string;
  metadata?: Record<string, unknown>;
}

type AuditDb = Pick<Prisma.TransactionClient, "auditLog">;

/**
 * Ghi AuditLog. Truyền `tx` (Prisma.TransactionClient) khi gọi trong $transaction
 * để log được rollback cùng nghiệp vụ nếu có lỗi.
 */
export async function writeAudit(input: AuditEntryInput, db: AuditDb = prisma): Promise<void> {
  await db.auditLog.create({
    data: {
      actorId: input.actor?.id ?? null,
      actorName: input.actor?.name ?? "Hệ thống",
      actorRole: input.actor?.role ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      projectId: input.projectId ?? null,
      summary: input.summary,
      metadataJson: input.metadata ? JSON.stringify(input.metadata) : null,
    },
  });
}
