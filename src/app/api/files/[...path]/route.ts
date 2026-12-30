import { readFile } from "node:fs/promises";
import path from "node:path";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getAccessibleProjectIds } from "@/lib/project-access";
import { createPresignedGetUrl, isObjectStorageConfigured } from "@/lib/r2";
import { isSafeUploadPath, uploadRoot } from "@/lib/storage";

export const runtime = "nodejs";

const MIME: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
};

export async function GET(
  _request: Request,
  context: { params: Promise<{ path: string[] }> }
) {
  const session = await getSession();
  if (!session) {
    return new Response("Unauthorized", {
      status: 401,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const { path: segments } = await context.params;
  const relativeKey = segments.join("/");
  if (!isSafeUploadPath(relativeKey)) {
    return new Response("Forbidden", { status: 403 });
  }

  // Chứng từ tạm ứng/chi phí và ảnh DSR:
  // - Giám đốc & Kế toán xem được toàn bộ
  // - Kỹ sư sở hữu phiếu chi luôn xem được chứng từ của mình
  // - Vai trò hiện trường (DESIGN/PM_SITE/OM_TECH) chỉ xem file thuộc dự án được phân công
  // - WAREHOUSE & SALES không được xem chứng từ chi phí ví của người khác
  const role = session.user.role;
  const isFinanceAdmin = role === "DIRECTOR" || role === "ACCOUNTING";
  if (!isFinanceAdmin) {
    if (relativeKey.startsWith("qaqc/")) {
      const accessibleProjectIds = await getAccessibleProjectIds(session.user);
      const scopeProjectIds = Array.isArray(accessibleProjectIds)
        ? accessibleProjectIds
        : (
            await prisma.projectMember.findMany({
              where: { userId: session.user.id },
              select: { projectId: true },
            })
          ).map((m) => m.projectId);
      if (scopeProjectIds.length === 0) return new Response("Forbidden", { status: 403 });
      const qaqcCount = await prisma.qaqcForm.count({
        where: {
          projectId: { in: scopeProjectIds },
          attachmentsJson: { contains: relativeKey },
        },
      });
      if (qaqcCount === 0) return new Response("Forbidden", { status: 403 });
    } else if (relativeKey.startsWith("claims/")) {
      const accessibleProjectIds = await getAccessibleProjectIds(session.user);
      const claim = await prisma.expenseClaim.findFirst({
        where: { receiptPath: relativeKey },
        select: { projectId: true, wallet: { select: { userId: true } } },
      });
      if (!claim) return new Response("Forbidden", { status: 403 });
      const isOwner = claim.wallet.userId === session.user.id;
      const inMemberProject =
        Array.isArray(accessibleProjectIds) && accessibleProjectIds.includes(claim.projectId);
      if (!isOwner && !inMemberProject) {
        return new Response("Forbidden", { status: 403 });
      }
    } else {
      const accessibleProjectIds = await getAccessibleProjectIds(session.user);
      if (accessibleProjectIds !== null) {
        if (accessibleProjectIds.length === 0) {
          return new Response("Forbidden", { status: 403 });
        }
        const dsrCount = await prisma.dailySiteReport.count({
          where: {
            projectId: { in: accessibleProjectIds },
            photosJson: { contains: relativeKey },
          },
        });
        if (dsrCount === 0) {
          return new Response("Forbidden", { status: 403 });
        }
      } else {
        // WAREHOUSE/SALES chỉ xem ảnh DSR khi trực tiếp là thành viên dự án đó
        const memberProjectIds = (
          await prisma.projectMember.findMany({
            where: { userId: session.user.id },
            select: { projectId: true },
          })
        ).map((m) => m.projectId);
        if (memberProjectIds.length === 0) return new Response("Forbidden", { status: 403 });
        const dsrCount = await prisma.dailySiteReport.count({
          where: {
            projectId: { in: memberProjectIds },
            photosJson: { contains: relativeKey },
          },
        });
        if (dsrCount === 0) return new Response("Forbidden", { status: 403 });
      }
    }
  }

  // Khi dùng R2/S3: redirect sang presigned GET URL (hết hạn 5 phút)
  if (isObjectStorageConfigured()) {
    try {
      const signedUrl = await createPresignedGetUrl(relativeKey, 300);
      return new Response(null, {
        status: 302,
        headers: { Location: signedUrl, "Cache-Control": "no-store" },
      });
    } catch {
      return new Response("Storage error", { status: 502 });
    }
  }

  const root = uploadRoot();
  const resolved = path.resolve(root, ...segments);
  if (resolved !== root && !resolved.startsWith(root + path.sep)) {
    return new Response("Forbidden", { status: 403 });
  }
  try {
    const data = await readFile(resolved);
    const type = MIME[path.extname(resolved).toLowerCase()] ?? "application/octet-stream";
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": type,
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
