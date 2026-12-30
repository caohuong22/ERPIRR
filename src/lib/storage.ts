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

function matchesFileMagic(buf: Buffer, ext: string): boolean {
  if (ext === ".jpg" || ext === ".jpeg") {
    return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (ext === ".png") {
    return (
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  if (ext === ".webp") {
    return (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString("ascii") === "RIFF" &&
      buf.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  if (ext === ".pdf") {
    return buf.length >= 5 && buf.subarray(0, 5).toString("ascii") === "%PDF-";
  }
  return false;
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
  if (file.type && !ALLOWED_UPLOAD_MIME[file.type.toLowerCase()]) {
    return { error: "Định dạng MIME không được hỗ trợ (chỉ JPG/PNG/WEBP/PDF)" };
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  if (!matchesFileMagic(buffer, ext)) {
    return { error: "Nội dung file không khớp định dạng ảnh/PDF hợp lệ" };
  }

  const safeFolder = folder.replace(/[^a-z0-9_-]/gi, "") || "misc";
  const filename = `${randomUUID()}${ext}`;
  const dir = path.join(/*turbopackIgnore: true*/ uploadRoot(), safeFolder);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(/*turbopackIgnore: true*/ dir, filename), buffer);
  return { path: `${safeFolder}/${filename}` };
}

/**
 * Chỉ chấp nhận đường dẫn do upload của hệ thống sinh ra (chống path traversal).
 */
export function isSafeUploadPath(relativePath: string): boolean {
  return /^(claims|dsr|qaqc|misc)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|pdf)$/i.test(
    relativePath
  );
}

export const ALLOWED_UPLOAD_FOLDERS = new Set(["claims", "dsr", "qaqc", "misc"]);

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
