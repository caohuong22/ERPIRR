import { randomUUID } from "node:crypto";
import { access, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { isObjectStorageConfigured, objectExists } from "@/lib/r2";

export function uploadRoot(): string {
  return process.env.UPLOAD_DIR
    ? path.resolve(process.env.UPLOAD_DIR)
    : path.join(process.cwd(), "storage", "uploads");
}

const ALLOWED_EXT = new Set([".jpg", ".jpeg", ".png", ".webp", ".pdf"]);
export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

export const ALLOWED_UPLOAD_MIME: Record<string, { ext: string; contentType: string }> = {
  "image/jpeg": { ext: ".jpg", contentType: "image/jpeg" },
  "image/png": { ext: ".png", contentType: "image/png" },
  "image/webp": { ext: ".webp", contentType: "image/webp" },
  "application/pdf": { ext: ".pdf", contentType: "application/pdf" },
};

/** Sinh object key an toàn cho R2/S3 hoặc local (claims/<uuid>.<ext>) */
export function buildUploadKey(
  contentType: string,
  folder = "claims"
): { key: string; ext: string; contentType: string } | { error: string } {
  const meta = ALLOWED_UPLOAD_MIME[contentType];
  if (!meta) {
    return { error: "Chỉ chấp nhận ảnh JPG/PNG/WEBP hoặc PDF" };
  }
  const safeFolder = folder.replace(/[^a-z0-9_-]/gi, "") || "misc";
  return {
    key: `${safeFolder}/${randomUUID()}${meta.ext}`,
    ext: meta.ext,
    contentType: meta.contentType,
  };
}

export async function saveUpload(
  file: File,
  folder: string
): Promise<{ path: string; error?: never } | { path?: never; error: string }> {
  if (file.size === 0) return { error: "File rỗng" };
  if (file.size > MAX_UPLOAD_BYTES) return { error: "File tối đa 8MB" };

  const originalExt = path.extname(file.name).toLowerCase();
  const ext = ALLOWED_EXT.has(originalExt) ? originalExt : ".bin";
  if (!ALLOWED_EXT.has(ext)) {
    return { error: "Chỉ chấp nhận ảnh JPG/PNG/WEBP hoặc PDF" };
  }

  const safeFolder = folder.replace(/[^a-z0-9_-]/gi, "") || "misc";
  const filename = `${randomUUID()}${ext}`;
  const dir = path.join(/*turbopackIgnore: true*/ uploadRoot(), safeFolder);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(/*turbopackIgnore: true*/ dir, filename), Buffer.from(await file.arrayBuffer()));
  return { path: `${safeFolder}/${filename}` };
}

/**
 * Chỉ chấp nhận đường dẫn do upload của hệ thống sinh ra (chống path traversal).
 */
export function isSafeUploadPath(relativePath: string): boolean {
  return /^(claims|dsr|misc)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|pdf)$/i.test(
    relativePath
  );
}

export const ALLOWED_UPLOAD_FOLDERS = new Set(["claims", "dsr", "misc"]);

export async function uploadFileExists(relativePath: string): Promise<boolean> {
  if (!isSafeUploadPath(relativePath)) return false;
  if (isObjectStorageConfigured()) {
    return objectExists(relativePath);
  }
  try {
    await access(path.join(/*turbopackIgnore: true*/ uploadRoot(), relativePath));
    return true;
  } catch {
    return false;
  }
}
