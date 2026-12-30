"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ACCESS_DENIED_MESSAGE, requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { nextDocNo } from "@/lib/doc-number";
import { canAccessProject } from "@/lib/project-access";

function revalidateAssets(projectId?: string | null) {
  revalidatePath("/assets");
  revalidatePath("/reports");
  revalidatePath("/");
  if (projectId) revalidatePath(`/projects/${projectId}`);
}

const assetSchema = z.object({
  assetCode: z.string().trim().max(40).optional(),
  name: z.string().trim().min(2, "Nhập tên tài sản"),
  category: z.enum(["MACHINERY", "VEHICLE", "TOOL", "IT_EQUIPMENT", "OTHER"]),
  serialNo: z.string().trim().max(80).optional(),
  purchaseDate: z.string().min(1, "Chọn ngày mua"),
  purchaseCost: z.coerce.number().positive("Nguyên giá phải > 0"),
  salvageValue: z.coerce.number().min(0).default(0),
  usefulLifeMonths: z.coerce.number().int().min(1, "Thời gian khấu hao phải >= 1 tháng").max(600),
  projectId: z.string().optional(),
  location: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(500).optional(),
});

export async function createFixedAssetAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "ACCOUNTING"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };

  const parsed = assetSchema.safeParse({
    assetCode: formData.get("assetCode") || undefined,
    name: formData.get("name"),
    category: formData.get("category"),
    serialNo: formData.get("serialNo") || undefined,
    purchaseDate: formData.get("purchaseDate"),
    purchaseCost: formData.get("purchaseCost"),
    salvageValue: formData.get("salvageValue") ?? 0,
    usefulLifeMonths: formData.get("usefulLifeMonths"),
    projectId: formData.get("projectId") || undefined,
    location: formData.get("location") || undefined,
    notes: formData.get("notes") || undefined,
  });
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Dữ liệu tài sản không hợp lệ" };
  }
  const d = parsed.data;
  if (d.salvageValue >= d.purchaseCost) {
    return { ok: false as const, error: "Giá trị thu hồi phải nhỏ hơn nguyên giá" };
  }
  const purchaseDate = new Date(d.purchaseDate);
  if (Number.isNaN(purchaseDate.getTime())) {
    return { ok: false as const, error: "Ngày mua không hợp lệ" };
  }
  if (d.projectId && !(await canAccessProject(user, d.projectId))) {
    return { ok: false as const, error: "Bạn chưa được phân công vào dự án này." };
  }
  try {
    const asset = await prisma.$transaction(async (tx) => {
      const assetCode = d.assetCode || (await nextDocNo(tx, "TS", { padStart: 4 }));
      const duplicate = await tx.fixedAsset.findUnique({ where: { assetCode } });
      if (duplicate) throw new Error(`Mã tài sản ${assetCode} đã tồn tại`);
      const created = await tx.fixedAsset.create({
        data: {
          assetCode,
          name: d.name,
          category: d.category,
          serialNo: d.serialNo || null,
          purchaseDate,
          purchaseCost: d.purchaseCost,
          salvageValue: d.salvageValue,
          usefulLifeMonths: d.usefulLifeMonths,
          projectId: d.projectId || null,
          location: d.location || null,
          notes: d.notes || null,
          createdBy: user.name,
        },
      });
      await writeAudit(
        {
          actor: user,
          action: "FIXED_ASSET_CREATED",
          entityType: "FIXED_ASSET",
          entityId: created.id,
          projectId: created.projectId,
          summary: `${user.name} ghi nhận tài sản ${created.assetCode} — ${created.name}: ${Math.round(created.purchaseCost).toLocaleString("vi-VN")} đ, khấu hao ${created.usefulLifeMonths} tháng`,
          metadata: { assetCode, purchaseCost: created.purchaseCost, usefulLifeMonths: created.usefulLifeMonths },
        },
        tx
      );
      return created;
    });
    revalidateAssets(asset.projectId);
    return { ok: true as const, message: `Đã ghi nhận tài sản ${asset.assetCode}` };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Không tạo được tài sản" };
  }
}

export async function updateFixedAssetAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "ACCOUNTING"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const parsed = z
    .object({
      id: z.string().min(1),
      name: z.string().trim().min(2, "Nhập tên tài sản"),
      serialNo: z.string().trim().max(80).optional(),
      projectId: z.string().optional(),
      location: z.string().trim().max(120).optional(),
      notes: z.string().trim().max(500).optional(),
    })
    .safeParse({
      id: formData.get("id"),
      name: formData.get("name"),
      serialNo: formData.get("serialNo") || undefined,
      projectId: formData.get("projectId") || undefined,
      location: formData.get("location") || undefined,
      notes: formData.get("notes") || undefined,
    });
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Dữ liệu tài sản không hợp lệ" };
  }
  const d = parsed.data;
  const asset = await prisma.fixedAsset.findUnique({ where: { id: d.id } });
  if (!asset) return { ok: false as const, error: "Không tìm thấy tài sản" };
  if (d.projectId && !(await canAccessProject(user, d.projectId))) {
    return { ok: false as const, error: "Bạn chưa được phân công vào dự án này." };
  }
  await prisma.fixedAsset.update({
    where: { id: asset.id },
    data: {
      name: d.name,
      serialNo: d.serialNo || null,
      projectId: d.projectId || null,
      location: d.location || null,
      notes: d.notes || null,
    },
  });
  await writeAudit({
    actor: user,
    action: "FIXED_ASSET_UPDATED",
    entityType: "FIXED_ASSET",
    entityId: asset.id,
    projectId: d.projectId || asset.projectId,
    summary: `${user.name} cập nhật tài sản ${asset.assetCode} — ${d.name}`,
    metadata: { assetCode: asset.assetCode },
  });
  revalidateAssets(d.projectId || asset.projectId);
  return { ok: true as const };
}

export async function disposeFixedAssetAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "ACCOUNTING"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const id = String(formData.get("id") ?? "").trim();
  const note = String(formData.get("note") ?? "").trim();
  if (!id) return { ok: false as const, error: "Thiếu tài sản" };
  const asset = await prisma.fixedAsset.findUnique({ where: { id } });
  if (!asset) return { ok: false as const, error: "Không tìm thấy tài sản" };
  if (asset.status === "DISPOSED") return { ok: false as const, error: "Tài sản đã thanh lý" };
  await prisma.fixedAsset.update({
    where: { id },
    data: { status: "DISPOSED", disposedAt: new Date(), disposalNote: note || null },
  });
  await writeAudit({
    actor: user,
    action: "FIXED_ASSET_DISPOSED",
    entityType: "FIXED_ASSET",
    entityId: asset.id,
    projectId: asset.projectId,
    summary: `${user.name} thanh lý tài sản ${asset.assetCode} — ${asset.name}${note ? `: ${note}` : ""}`,
    metadata: { assetCode: asset.assetCode, note },
  });
  revalidateAssets(asset.projectId);
  return { ok: true as const };
}

export async function deleteFixedAssetAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { ok: false as const, error: "Thiếu tài sản" };
  const asset = await prisma.fixedAsset.findUnique({
    where: { id },
    include: { depreciations: true },
  });
  if (!asset) return { ok: false as const, error: "Không tìm thấy tài sản" };
  if (asset.depreciations.length > 0) {
    return { ok: false as const, error: "Tài sản đã phát sinh khấu hao — không thể xoá, hãy thanh lý nếu không còn dùng." };
  }
  await prisma.fixedAsset.delete({ where: { id } });
  await writeAudit({
    actor: user,
    action: "FIXED_ASSET_DELETED",
    entityType: "FIXED_ASSET",
    entityId: asset.id,
    projectId: asset.projectId,
    summary: `${user.name} xoá tài sản ${asset.assetCode} — ${asset.name}`,
  });
  revalidateAssets(asset.projectId);
  return { ok: true as const };
}

function periodsBetween(start: Date, end: Date): number {
  return (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth());
}

export async function postDepreciationAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "ACCOUNTING"]);
  if (!user) return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  const period = String(formData.get("period") ?? "").trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) {
    return { ok: false as const, error: "Kỳ khấu hao phải có dạng YYYY-MM" };
  }
  const [yearStr, monthStr] = period.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const periodEnd = new Date(year, month, 0, 23, 59, 59, 999);

  const assets = await prisma.fixedAsset.findMany({
    where: { status: "ACTIVE", purchaseDate: { lte: periodEnd } },
    include: { depreciations: { orderBy: { period: "asc" } } },
  });

  let postedCount = 0;
  let totalAmount = 0;
  const skipped: string[] = [];

  try {
    await prisma.$transaction(async (tx) => {
      for (const asset of assets) {
        const purchaseMonth = new Date(asset.purchaseDate.getFullYear(), asset.purchaseDate.getMonth(), 1);
        const currentMonth = new Date(year, month - 1, 1);
        const elapsed = periodsBetween(purchaseMonth, currentMonth) + 1;
        if (elapsed < 1 || elapsed > asset.usefulLifeMonths) {
          skipped.push(`${asset.assetCode} (ngoài kỳ khấu hao)`);
          continue;
        }
        if (asset.depreciations.some((dep) => dep.period === period)) {
          skipped.push(`${asset.assetCode} (đã ghi kỳ này)`);
          continue;
        }
        const depreciable = asset.purchaseCost - asset.salvageValue;
        const monthly = Math.round((depreciable / asset.usefulLifeMonths) * 100) / 100;
        const already = asset.depreciations.reduce((s, dep) => s + dep.amount, 0);
        const remaining = Math.max(0, Math.round((depreciable - already) * 100) / 100);
        const amount = Math.min(monthly, remaining);
        if (amount <= 0.009) {
          skipped.push(`${asset.assetCode} (đã khấu hao hết)`);
          continue;
        }

        let expenseId: string | null = null;
        if (asset.projectId) {
          const expenseNo = await nextDocNo(tx, "CP");
          const expense = await tx.projectExpense.create({
            data: {
              expenseNo,
              projectId: asset.projectId,
              submittedBy: user.name,
              expenseCategory: "EQUIPMENT_RENTAL",
              description: `Khấu hao tài sản ${asset.assetCode} — ${asset.name} kỳ ${period}`,
              amount,
              expenseDate: periodEnd,
              status: "APPROVED",
              approvedBy: user.name,
            },
          });
          expenseId = expense.id;
        }
        await tx.assetDepreciation.create({
          data: {
            assetId: asset.id,
            period,
            amount,
            expenseId,
            createdBy: user.name,
          },
        });
        postedCount += 1;
        totalAmount += amount;
      }

      if (postedCount > 0) {
        await writeAudit(
          {
            actor: user,
            action: "DEPRECIATION_POSTED",
            entityType: "ASSET_DEPRECIATION",
            entityId: period,
            summary: `${user.name} ghi khấu hao kỳ ${period}: ${postedCount} tài sản, tổng ${Math.round(totalAmount).toLocaleString("vi-VN")} đ`,
            metadata: { period, postedCount, totalAmount, skipped },
          },
          tx
        );
      }
    });
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Không ghi được khấu hao" };
  }

  revalidateAssets(null);
  if (postedCount === 0) {
    return {
      ok: false as const,
      error: `Không có tài sản nào cần ghi khấu hao kỳ ${period}${skipped.length ? ` (${skipped.slice(0, 3).join("; ")}${skipped.length > 3 ? "…" : ""})` : ""}`,
    };
  }
  return {
    ok: true as const,
    message: `Đã ghi khấu hao kỳ ${period}: ${postedCount} tài sản, tổng ${Math.round(totalAmount).toLocaleString("vi-VN")} đ${skipped.length ? ` · bỏ qua ${skipped.length}` : ""}`,
  };
}
