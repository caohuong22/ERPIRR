export type UploadReceiptResult =
  | { ok: true; path: string }
  | { ok: false; error: string; networkError?: boolean };

/**
 * Tải chứng từ từ trình duyệt:
 * 1) Xin presigned URL (R2/S3) → PUT trực tiếp lên object storage.
 * 2) Nếu chưa cấu hình R2 → fallback Route Handler local /api/uploads/receipt.
 */
export async function uploadReceiptFile(
  file: File,
  folder: "claims" | "dsr" | "qaqc" = "claims"
): Promise<UploadReceiptResult> {
  try {
    const presignRes = await fetch("/api/uploads/presign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fileName: file.name,
        contentType: file.type || "application/octet-stream",
        size: file.size,
        folder,
      }),
    });
    let presign: {
      ok?: boolean;
      mode?: string;
      uploadUrl?: string;
      key?: string;
      headers?: Record<string, string>;
      error?: string;
    } = {};
    try {
      presign = (await presignRes.json()) as typeof presign;
    } catch {
      presign = {};
    }
    if (!presignRes.ok || !presign.ok) {
      return { ok: false, error: presign.error ?? "Không xin được URL tải lên chứng từ" };
    }

    if (presign.mode === "r2" && presign.uploadUrl && presign.key) {
      const putRes = await fetch(presign.uploadUrl, {
        method: "PUT",
        headers: presign.headers ?? { "Content-Type": file.type },
        body: file,
      });
      if (!putRes.ok) {
        return { ok: false, error: `Tải chứng từ lên R2/S3 thất bại (mã ${putRes.status})` };
      }
      return { ok: true, path: presign.key };
    }

    const fd = new FormData();
    fd.append("file", file);
    fd.append("folder", folder);
    const localRes = await fetch("/api/uploads/receipt", { method: "POST", body: fd });
    let local: { ok?: boolean; path?: string; error?: string } = {};
    try {
      local = (await localRes.json()) as typeof local;
    } catch {
      local = {};
    }
    if (!localRes.ok || !local.ok || !local.path) {
      return { ok: false, error: local.error ?? "Không tải lên được chứng từ" };
    }
    return { ok: true, path: local.path };
  } catch {
    return { ok: false, error: "Mất kết nối khi tải chứng từ", networkError: true };
  }
}
