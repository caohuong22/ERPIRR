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

  // Vai trò hiện trường chỉ được xem chứng từ/ảnh thuộc dự án được phân công
  const accessibleProjectIds = await getAccessibleProjectIds(session.user);
  if (accessibleProjectIds !== null) {
    if (accessibleProjectIds.length === 0) {
      return new Response("Forbidden", { status: 403 });
    }
    const [claim, dsrCount] = await Promise.all([
      prisma.expenseClaim.findFirst({
        where: { receiptPath: relativeKey, projectId: { in: accessibleProjectIds } },
        select: { id: true },
      }),
      prisma.dailySiteReport.count({
        where: {
          projectId: { in: accessibleProjectIds },
          photosJson: { contains: relativeKey },
        },
      }),
    ]);
    if (!claim && dsrCount === 0) {
      return new Response("Forbidden", { status: 403 });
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
