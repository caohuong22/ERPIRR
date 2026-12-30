import { getSession } from "@/lib/auth";
import { buildWorkbookBuffer, xlsxResponseHeaders } from "@/lib/excel";

export const runtime = "nodejs";

interface ExportPayload {
  fileName?: unknown;
  sheetName?: unknown;
  headers?: unknown;
  rows?: unknown;
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) {
    return Response.json({ ok: false, error: "Chưa đăng nhập hoặc phiên hết hạn" }, { status: 401 });
  }

  let payload: ExportPayload;
  try {
    payload = (await request.json()) as ExportPayload;
  } catch {
    return Response.json({ ok: false, error: "Dữ liệu xuất Excel không hợp lệ" }, { status: 400 });
  }

  const headers = Array.isArray(payload.headers)
    ? payload.headers.filter((h): h is string => typeof h === "string").slice(0, 80)
    : [];
  if (headers.length === 0) {
    return Response.json({ ok: false, error: "Thiếu tiêu đề cột" }, { status: 400 });
  }
  const rawRows = Array.isArray(payload.rows) ? payload.rows.slice(0, 5000) : [];
  const rows: Array<Array<string | number>> = [headers];
  for (const rawRow of rawRows) {
    if (!Array.isArray(rawRow)) continue;
    rows.push(
      rawRow.slice(0, headers.length).map((cell) => {
        if (typeof cell === "number" && Number.isFinite(cell)) return cell;
        if (cell == null) return "";
        return String(cell).slice(0, 2000);
      })
    );
  }

  const requestedName =
    typeof payload.fileName === "string" && payload.fileName.trim()
      ? payload.fileName.trim().replace(/[\\/:*?"<>|]/g, "_").slice(0, 120)
      : "ERPIRR-du-lieu.xlsx";
  const fileName = requestedName.toLowerCase().endsWith(".xlsx") ? requestedName : `${requestedName}.xlsx`;
  const sheetName = typeof payload.sheetName === "string" && payload.sheetName.trim() ? payload.sheetName.trim() : "DuLieu";

  const buffer = await buildWorkbookBuffer([{ name: sheetName, rows }]);
  return new Response(new Uint8Array(buffer), {
    status: 200,
    headers: xlsxResponseHeaders(fileName),
  });
}
