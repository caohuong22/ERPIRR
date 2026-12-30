import { writeAudit } from "@/lib/audit";
import { requireRole } from "@/lib/auth";
import { saveUpload } from "@/lib/storage";
import { ROLES } from "@/lib/roles";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const user = await requireRole(ROLES);
  if (!user) {
    return Response.json({ ok: false, error: "Chưa đăng nhập hoặc phiên hết hạn" }, { status: 401 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return Response.json({ ok: false, error: "Dữ liệu tải lên không hợp lệ" }, { status: 400 });
  }

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return Response.json({ ok: false, error: "Chưa chọn file chứng từ" }, { status: 400 });
  }
  const rawFolder = String(formData.get("folder") ?? "claims");
  const folder = rawFolder === "dsr" ? "dsr" : rawFolder === "misc" ? "misc" : "claims";

  const saved = await saveUpload(file, folder);
  if (saved.error) {
    return Response.json({ ok: false, error: saved.error }, { status: 400 });
  }

  await writeAudit({
    actor: user,
    action: "RECEIPT_UPLOADED",
    entityType: "UPLOAD",
    entityId: saved.path,
    summary: `${user.name} tải lên chứng từ ${file.name} (${Math.round(file.size / 1024)} KB)`,
    metadata: { path: saved.path, fileName: file.name, size: file.size, mime: file.type },
  });

  return Response.json({ ok: true, path: saved.path });
}
