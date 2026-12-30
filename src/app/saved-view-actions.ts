"use server";

import { z } from "zod";
import { ACCESS_DENIED_MESSAGE, requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { ROLES } from "@/lib/roles";

const ALLOWED_MODULES = new Set([
  "PROJECTS",
  "WH_STOCK",
  "WH_BOQ",
  "WH_MOVES",
  "WALLET_ADV",
  "WALLET_CLAIMS",
  "WALLET_TRANSFERS",
  "WALLET_TXNS",
  "WALLET_BALANCES",
  "WORKFORCE_WORKERS",
  "QAQC",
  "SITEWORK_TIMESHEETS",
  "PROCUREMENT_PO",
  "PROCUREMENT_MR",
  "PROCUREMENT_INVOICES",
  "WARRANTY_TICKETS",
  "WARRANTY_RECORDS",
  "CRM_LEADS",
  "CRM_QUOTES",
  "RFQ",
  "ASSETS",
  "REPORTS_AP",
  "REPORTS_AR",
  "REPORTS_BANK",
  "REPORTS_LEDGER",
  "REPORTS_VAT",
  "REPORTS_BUDGET",
  "PAYROLL",
]);

export interface SavedModuleView {
  id: string;
  name: string;
  isShared: boolean;
  isOwner: boolean;
  ownerName: string;
  configJson: string;
}

type ListResult =
  | { ok: true; views: SavedModuleView[] }
  | { ok: false; error: string };

export async function listModuleViewsAction(module: string): Promise<ListResult> {
  const user = await requireRole(ROLES);
  if (!user) return { ok: false, error: ACCESS_DENIED_MESSAGE };
  if (!ALLOWED_MODULES.has(module)) return { ok: false, error: "Module bộ lọc không hợp lệ" };

  const views = await prisma.savedView.findMany({
    where: { module, OR: [{ userId: user.id }, { isShared: true }] },
    include: { user: { select: { name: true } } },
    orderBy: [{ createdAt: "asc" }],
  });
  return {
    ok: true,
    views: views.map((v) => ({
      id: v.id,
      name: v.name,
      isShared: v.isShared,
      isOwner: v.userId === user.id,
      ownerName: v.user.name,
      configJson: v.configJson,
    })),
  };
}

const saveSchema = z.object({
  module: z.string().min(2).max(40),
  name: z.string().trim().min(2, "Tên bộ lọc tối thiểu 2 ký tự").max(50, "Tên bộ lọc tối đa 50 ký tự"),
  configJson: z.string().min(2, "Thiếu cấu hình bộ lọc").max(10000, "Cấu hình bộ lọc quá lớn"),
  isShared: z.boolean().default(false),
});

type SaveResult =
  | { ok: true; view: SavedModuleView }
  | { ok: false; error: string };

export async function saveModuleViewAction(formData: FormData): Promise<SaveResult> {
  const user = await requireRole(ROLES);
  if (!user) return { ok: false, error: ACCESS_DENIED_MESSAGE };

  const parsed = saveSchema.safeParse({
    module: formData.get("module"),
    name: formData.get("name"),
    configJson: formData.get("configJson"),
    isShared: formData.get("isShared") === "on" || formData.get("isShared") === "true",
  });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu bộ lọc không hợp lệ" };
  }
  const d = parsed.data;
  if (!ALLOWED_MODULES.has(d.module)) return { ok: false, error: "Module bộ lọc không hợp lệ" };

  try {
    JSON.parse(d.configJson);
  } catch {
    return { ok: false, error: "Cấu hình bộ lọc không hợp lệ" };
  }

  const duplicate = await prisma.savedView.findUnique({
    where: { userId_module_name: { userId: user.id, module: d.module, name: d.name } },
  });
  if (duplicate) return { ok: false, error: "Bạn đã có bộ lọc cùng tên trong mục này — chọn tên khác" };
  const totalViews = await prisma.savedView.count({
    where: { userId: user.id, module: d.module },
  });
  if (totalViews >= 20) {
    return { ok: false, error: "Mỗi mục chỉ lưu tối đa 20 bộ lọc — hãy xóa bớt bộ lọc cũ." };
  }

  const view = await prisma.savedView.create({
    data: {
      userId: user.id,
      module: d.module,
      name: d.name,
      configJson: d.configJson,
      isShared: d.isShared,
    },
  });
  await writeAudit({
    actor: user,
    action: "SAVED_VIEW_CREATED",
    entityType: "SAVED_VIEW",
    entityId: view.id,
    summary: `${user.name} lưu bộ lọc "${d.name}" cho ${d.module}${d.isShared ? " (chia sẻ)" : ""}`,
  });
  return {
    ok: true,
    view: {
      id: view.id,
      name: view.name,
      isShared: view.isShared,
      isOwner: true,
      ownerName: user.name,
      configJson: view.configJson,
    },
  };
}

type DeleteResult = { ok: true; id: string } | { ok: false; error: string };

export async function deleteModuleViewAction(formData: FormData): Promise<DeleteResult> {
  const user = await requireRole(ROLES);
  if (!user) return { ok: false, error: ACCESS_DENIED_MESSAGE };
  const viewId = String(formData.get("viewId") ?? "");
  if (!viewId) return { ok: false, error: "Thiếu bộ lọc cần xóa" };

  const view = await prisma.savedView.findUnique({ where: { id: viewId } });
  if (!view || !ALLOWED_MODULES.has(view.module)) {
    return { ok: false, error: "Không tìm thấy bộ lọc" };
  }
  if (view.userId !== user.id && user.role !== "DIRECTOR") {
    return { ok: false, error: "Chỉ người tạo hoặc Giám đốc được xóa bộ lọc" };
  }
  await prisma.savedView.delete({ where: { id: view.id } });
  await writeAudit({
    actor: user,
    action: "SAVED_VIEW_DELETED",
    entityType: "SAVED_VIEW",
    entityId: view.id,
    summary: `${user.name} xóa bộ lọc "${view.name}" (${view.module})`,
  });
  return { ok: true, id: view.id };
}
