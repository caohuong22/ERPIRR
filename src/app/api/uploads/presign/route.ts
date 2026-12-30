import { requireRole } from "@/lib/auth";
import { isObjectStorageConfigured, createPresignedPutUrl } from "@/lib/r2";
import { ROLES } from "@/lib/roles";
import { buildUploadKey, MAX_UPLOAD_BYTES } from "@/lib/storage";

export const runtime = "nodejs";

/**
 * Xin URL upload chứng từ:
 * - Nếu cấu hình R2/S3: trả presigned PUT URL để điện thoại upload trực tiếp lên object storage.
 * - Nếu chưa cấu hình: trả mode "local" để client fallback sang POST /api/uploads/receipt.
 */
export async function POST(request: Request) {
  const user = await requireRole(ROLES);
  if (!user) {
    return Response.json({ ok: false, error: "Chưa đăng nhập hoặc phiên hết hạn" }, { status: 401 });
  }

  let payload: { fileName?: unknown; contentType?: unknown; size?: unknown };
  try {
    payload = (await request.json()) as typeof payload;
  } catch {
    return Response.json({ ok: false, error: "Dữ liệu không hợp lệ" }, { status: 400 });
  }

  const contentType = typeof payload.contentType === "string" ? payload.contentType.toLowerCase() : "";
  const size = typeof payload.size === "number" ? payload.size : 0;
  const rawFolder = typeof (payload as { folder?: unknown }).folder === "string" ? String((payload as { folder?: unknown }).folder) : "claims";
  const folder = rawFolder === "dsr" ? "dsr" : "claims";

  if (size <= 0 || size > MAX_UPLOAD_BYTES) {
    return Response.json(
      { ok: false, error: `File phải từ 1 byte đến ${Math.round(MAX_UPLOAD_BYTES / 1024 / 1024)}MB` },
      { status: 400 }
    );
  }

  const built = buildUploadKey(contentType, folder);
  if ("error" in built) {
    return Response.json({ ok: false, error: built.error }, { status: 400 });
  }

  if (!isObjectStorageConfigured()) {
    return Response.json({ ok: true, mode: "local" });
  }

  try {
    const uploadUrl = await createPresignedPutUrl(built.key, built.contentType, 300);
    return Response.json({
      ok: true,
      mode: "r2",
      key: built.key,
      uploadUrl,
      method: "PUT",
      headers: { "Content-Type": built.contentType },
      expiresInSeconds: 300,
    });
  } catch {
    return Response.json(
      { ok: false, error: "Không tạo được URL tải lên R2/S3. Kiểm tra cấu hình R2_*." },
      { status: 500 }
    );
  }
}
