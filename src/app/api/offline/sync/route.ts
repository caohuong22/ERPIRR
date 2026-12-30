import { NextResponse } from "next/server";
import { createDailySiteReportAction } from "@/app/actions";
import { createExpenseClaimAction } from "@/app/wallet-actions";
import { getSession } from "@/lib/auth";
import {
  fileFromBase64,
  offlineSyncRequestSchema,
  withOriginalSuffix,
} from "../synchronizer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function uploadViaRoute(
  request: Request,
  file: File,
  folder: "claims" | "dsr"
): Promise<{ ok: true; path: string } | { ok: false; error: string }> {
  const fd = new FormData();
  fd.set("file", file);
  fd.set("folder", folder);
  const res = await fetch(new URL("/api/uploads/receipt", request.url), {
    method: "POST",
    headers: { cookie: request.headers.get("cookie") ?? "" },
    body: fd,
  });
  try {
    const data = (await res.json()) as { ok?: boolean; path?: string; error?: string };
    if (!res.ok || !data.ok || !data.path) {
      return { ok: false, error: data.error ?? "Tải ảnh thất bại" };
    }
    return { ok: true, path: data.path };
  } catch {
    return { ok: false, error: "Phản hồi upload không hợp lệ" };
  }
}

/** Background Sync từ Service Worker: phát lại hàng đợi Dexie khi có mạng. */
export async function POST(request: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = offlineSyncRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Invalid payload" }, { status: 400 });
  }

  const results: Array<{ id: string; outcome: "done" | "drop" | "retry"; error?: string }> = [];
  for (const item of parsed.data.items) {
    try {
      const fd = new FormData();
      for (const [key, value] of Object.entries(item.payload)) fd.set(key, value);
      fd.set("idempotencyKey", item.id);
      const folder = item.kind === "DSR" ? "dsr" : "claims";

      const file = fileFromBase64(item.fileBase64, item.fileName, item.fileType);
      if (file) {
        const uploaded = await uploadViaRoute(request, file, folder);
        if (!uploaded.ok) {
          results.push({ id: item.id, outcome: "retry", error: uploaded.error });
          continue;
        }
        if (item.kind === "CLAIM") fd.set("receiptPath", uploaded.path);
        else fd.set("photosJson", JSON.stringify([uploaded.path]));
      }

      const original = fileFromBase64(
        item.originalFileBase64,
        item.originalFileName ? withOriginalSuffix(item.originalFileName) : item.fileName ? withOriginalSuffix(item.fileName) : null,
        item.originalFileType
      );
      if (original) {
        const savedOriginal = await uploadViaRoute(request, original, folder);
        if (savedOriginal.ok) {
          fd.set(
            item.kind === "CLAIM" ? "originalReceiptPath" : "originalPhotoPath",
            savedOriginal.path
          );
        }
      }

      const res =
        item.kind === "CLAIM"
          ? await createExpenseClaimAction(fd)
          : await createDailySiteReportAction(fd);
      results.push({ id: item.id, outcome: res.ok ? "done" : "drop", error: res.ok ? undefined : res.error });
    } catch (error) {
      results.push({
        id: item.id,
        outcome: "retry",
        error: error instanceof Error ? error.message : "Unknown error",
      });
    }
  }
  return NextResponse.json({ ok: true, results });
}
