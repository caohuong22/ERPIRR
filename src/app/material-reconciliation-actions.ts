"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ACCESS_DENIED_MESSAGE, requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { computeProjectBoqAllowance } from "@/lib/boq";
import { prisma } from "@/lib/db";
import { nextDocNo } from "@/lib/doc-number";
import { canAccessProject } from "@/lib/project-access";

function revalidate(projectId?: string | null) {
  revalidatePath("/warehouse");
  revalidatePath("/");
  if (projectId) revalidatePath(`/projects/${projectId}`);
}

/** Lập biên bản đối soát vật tư cuối công trình MAT-REC từ BOQ duyệt & phiếu kho thực tế. */
export async function generateMaterialReconciliationAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "WAREHOUSE", "PM_SITE"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const parsed = z
    .object({ projectId: z.string().min(1), notes: z.string().trim().max(500).optional() })
    .safeParse({
      projectId: formData.get("projectId"),
      notes: formData.get("notes") || undefined,
    });
  if (!parsed.success) return { ok: false as const, error: "Chọn dự án cần đối soát" };
  const { projectId, notes } = parsed.data;
  if (!(await canAccessProject(user, projectId))) {
    return { ok: false as const, error: "Bạn chưa được phân công vào dự án này." };
  }
  const [allowance, movements, approvedBoq] = await Promise.all([
    computeProjectBoqAllowance(prisma, projectId),
    prisma.stockMovement.findMany({
      where: {
        projectId,
        status: "POSTED",
        movementType: { in: ["ISSUE_PROJECT", "RETURN_PROJECT"] },
      },
      include: { lines: true },
    }),
    prisma.boqVersion.findFirst({
      where: { projectId, status: "APPROVED" },
      orderBy: { versionNo: "desc" },
      select: { id: true, versionNo: true },
    }),
  ]);
  if (!allowance.hasBoq) {
    return { ok: false as const, error: "Dự án chưa có BOQ đã duyệt để lập đối soát MAT-REC." };
  }
  const qtyByItem = new Map<string, { issued: number; returned: number; issuedCost: number; returnedCost: number }>();
  for (const m of movements) {
    for (const l of m.lines) {
      const entry = qtyByItem.get(l.itemId) ?? { issued: 0, returned: 0, issuedCost: 0, returnedCost: 0 };
      if (m.movementType === "ISSUE_PROJECT") {
        entry.issued += l.baseQty;
        entry.issuedCost += l.totalCost;
      } else {
        entry.returned += l.baseQty;
        entry.returnedCost += l.totalCost;
      }
      qtyByItem.set(l.itemId, entry);
    }
  }

  const itemIds = Array.from(
    new Set([...allowance.rows.map((r) => r.itemId), ...qtyByItem.keys()])
  );
  const items = await prisma.item.findMany({
    where: { id: { in: itemIds } },
    select: { id: true, sku: true, name: true, baseUom: true, standardCost: true },
  });
  const itemById = new Map(items.map((i) => [i.id, i]));
  const allowanceByItem = new Map(allowance.rows.map((r) => [r.itemId, r]));

  const snapshot = itemIds.map((itemId) => {
    const item = itemById.get(itemId);
    const allow = allowanceByItem.get(itemId);
    const actual = qtyByItem.get(itemId) ?? { issued: 0, returned: 0, issuedCost: 0, returnedCost: 0 };
    const allowedBaseQty = allow?.allowedBaseQty ?? 0;
    const netUsedQty = actual.issued - actual.returned;
    const netCost = actual.issuedCost - actual.returnedCost;
    const allowedCost = allowedBaseQty * (item?.standardCost ?? 0);
    const varianceQty = netUsedQty - allowedBaseQty;
    const variancePct = allowedBaseQty > 0 ? Math.round((varianceQty / allowedBaseQty) * 1000) / 10 : 0;
    return {
      itemId,
      sku: item?.sku ?? allow?.sku ?? "",
      name: item?.name ?? allow?.name ?? "",
      baseUom: item?.baseUom ?? allow?.baseUom ?? "",
      allowedBaseQty,
      issuedBaseQty: actual.issued,
      returnedBaseQty: actual.returned,
      netUsedQty,
      varianceQty,
      variancePct,
      allowedCost,
      issuedCost: actual.issuedCost,
      returnedCost: actual.returnedCost,
      netCost,
    };
  });
  snapshot.sort((a, b) => a.sku.localeCompare(b.sku));
  const totalAllowedCost = Math.round(snapshot.reduce((s, r) => s + r.allowedCost, 0));
  const totalIssuedCost = Math.round(snapshot.reduce((s, r) => s + r.issuedCost, 0));
  const totalReturnedCost = Math.round(snapshot.reduce((s, r) => s + r.returnedCost, 0));
  const netActualCost = totalIssuedCost - totalReturnedCost;
  const variancePct =
    totalAllowedCost > 0
      ? Math.round(((netActualCost - totalAllowedCost) / totalAllowedCost) * 1000) / 10
      : 0;

  try {
    const rec = await prisma.$transaction(async (tx) => {
      const recNo = await nextDocNo(tx, "MAT");
      const created = await tx.materialReconciliation.create({
        data: {
          recNo,
          projectId,
          boqVersionId: approvedBoq?.id ?? null,
          status: "DRAFT",
          snapshotJson: JSON.stringify(snapshot),
          totalAllowedCost,
          totalIssuedCost,
          totalReturnedCost,
          variancePct,
          notes: notes || null,
          createdBy: user.name,
        },
      });
      await writeAudit(
        {
          actor: user,
          action: "MAT_REC_GENERATED",
          entityType: "MATERIAL_RECONCILIATION",
          entityId: created.id,
          projectId,
          summary: `${user.name} lập biên bản đối soát vật tư ${recNo} (${snapshot.length} SKU, chênh thực thu/ròng ${variancePct}%)`,
          metadata: { recNo, totalAllowedCost, totalIssuedCost, totalReturnedCost, variancePct },
        },
        tx
      );
      return created;
    });
    revalidate(projectId);
    return { ok: true as const, message: `Đã lập biên bản MAT-REC ${rec.recNo}` };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Không lập được biên bản" };
  }
}

export async function setMaterialReconciliationStatusAction(formData: FormData) {
  const parsed = z
    .object({
      id: z.string().min(1),
      status: z.enum(["SUBMITTED", "APPROVED", "DRAFT"]),
    })
    .safeParse({ id: formData.get("id"), status: formData.get("status") });
  if (!parsed.success) return { ok: false as const, error: "Trạng thái không hợp lệ" };
  const neededRole =
    parsed.data.status === "APPROVED"
      ? (["DIRECTOR"] as const)
      : (["DIRECTOR", "WAREHOUSE", "PM_SITE"] as const);
  const user = await requireRole(neededRole);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const existing = await prisma.materialReconciliation.findUnique({ where: { id: parsed.data.id } });
  if (!existing) return { ok: false as const, error: "Không tìm thấy biên bản MAT-REC" };
  if (!(await canAccessProject(user, existing.projectId))) {
    return { ok: false as const, error: "Bạn chưa được phân công vào dự án này." };
  }
  await prisma.materialReconciliation.update({
    where: { id: existing.id },
    data: {
      status: parsed.data.status,
      approvedBy: parsed.data.status === "APPROVED" ? user.name : null,
      approvedAt: parsed.data.status === "APPROVED" ? new Date() : null,
    },
  });
  await writeAudit({
    actor: user,
    action: "MAT_REC_STATUS_CHANGED",
    entityType: "MATERIAL_RECONCILIATION",
    entityId: existing.id,
    projectId: existing.projectId,
    summary: `${user.name} chuyển biên bản ${existing.recNo}: ${existing.status} → ${parsed.data.status}`,
    metadata: { recNo: existing.recNo, status: parsed.data.status },
  });
  revalidate(existing.projectId);
  return { ok: true as const };
}

export async function deleteMaterialReconciliationAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { ok: false as const, error: "Thiếu biên bản" };
  const existing = await prisma.materialReconciliation.findUnique({ where: { id } });
  if (!existing) return { ok: false as const, error: "Không tìm thấy biên bản MAT-REC" };
  if (existing.status === "APPROVED") {
    return { ok: false as const, error: "Biên bản đã duyệt — không thể xoá." };
  }
  await prisma.materialReconciliation.delete({ where: { id } });
  await writeAudit({
    actor: user,
    action: "MAT_REC_DELETED",
    entityType: "MATERIAL_RECONCILIATION",
    entityId: id,
    projectId: existing.projectId,
    summary: `${user.name} xoá biên bản đối soát vật tư ${existing.recNo}`,
  });
  revalidate(existing.projectId);
  return { ok: true as const };
}
