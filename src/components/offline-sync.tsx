"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createDailySiteReportAction } from "@/app/actions";
import { createExpenseClaimAction } from "@/app/wallet-actions";
import {
  countOutbox,
  listOutbox,
  registerOutboxBackgroundSync,
  removeOutboxItem,
  type OutboxItem,
} from "@/lib/offline-queue";
import { uploadReceiptFile } from "@/lib/upload-client";

function withOriginalSuffix(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? `${name.slice(0, dot)}-original${name.slice(dot)}` : `${name}-original`;
}

async function syncOne(item: OutboxItem): Promise<"done" | "retry" | "drop"> {
  const fd = new FormData();
  for (const [key, value] of Object.entries(item.payload)) {
    fd.set(key, value);
  }
  fd.set("idempotencyKey", item.id);

  try {
    if (item.kind === "CLAIM") {
      if (item.file) {
        const file = new File(
          [item.file],
          item.fileName || "receipt.jpg",
          { type: item.fileType || item.file.type || "image/jpeg" }
        );
        const uploaded = await uploadReceiptFile(file);
        if (!uploaded.ok) {
          return uploaded.networkError ? "retry" : "drop";
        }
        fd.set("receiptPath", uploaded.path);
      }
      if (item.originalFile) {
        const original = new File(
          [item.originalFile],
          withOriginalSuffix(item.originalFileName || item.fileName || "receipt.jpg"),
          { type: item.originalFileType || "image/jpeg" }
        );
        const savedOriginal = await uploadReceiptFile(original);
        if (savedOriginal.ok) fd.set("originalReceiptPath", savedOriginal.path);
      }
      const res = await createExpenseClaimAction(fd);
      return res.ok ? "done" : "drop";
    }
    if (item.kind === "DSR") {
      if (item.file) {
        const file = new File(
          [item.file],
          item.fileName || "site-photo.jpg",
          { type: item.fileType || item.file.type || "image/jpeg" }
        );
        const uploaded = await uploadReceiptFile(file, "dsr");
        if (!uploaded.ok) {
          return uploaded.networkError ? "retry" : "drop";
        }
        fd.set("photosJson", JSON.stringify([uploaded.path]));
      }
      if (item.originalFile) {
        const original = new File(
          [item.originalFile],
          withOriginalSuffix(item.originalFileName || item.fileName || "site-photo.jpg"),
          { type: item.originalFileType || "image/jpeg" }
        );
        const savedOriginal = await uploadReceiptFile(original, "dsr");
        if (savedOriginal.ok) fd.set("originalPhotoPath", savedOriginal.path);
      }
      const res = await createDailySiteReportAction(fd);
      return res.ok ? "done" : "drop";
    }
    return "drop";
  } catch {
    return "retry";
  }
}

/**
 * Hiển thị số bản ghi đang chờ đồng bộ và tự gửi khi có mạng trở lại
 * (hook vào /m layout — chỉ hoạt động khi người dùng mở ứng dụng mobile).
 */
export function OfflineSync() {
  const [pending, setPending] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const runningRef = useRef(false);

  const refresh = useCallback(async () => {
    try {
      setPending(await countOutbox());
    } catch {
      // IndexedDB có thể bị chặn ở chế độ riêng tư
    }
  }, []);

  const flush = useCallback(async () => {
    if (runningRef.current) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    runningRef.current = true;
    setSyncing(true);
    try {
      const items = await listOutbox();
      for (const item of items) {
        const outcome = await syncOne(item);
        if (outcome === "done" || outcome === "drop") {
          await removeOutboxItem(item.id);
        } else {
          break;
        }
      }
    } catch {
      // mất mạng giữa chừng — giữ hàng đợi
    } finally {
      runningRef.current = false;
      setSyncing(false);
      await refresh();
    }
  }, [refresh]);

  useEffect(() => {
    registerOutboxBackgroundSync();
    void refresh().then(() => void flush());
    const onOnline = () => void flush();
    const onOffline = () => void refresh();
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    const timer = window.setInterval(() => {
      void refresh();
      if (navigator.onLine) void flush();
    }, 20000);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.clearInterval(timer);
    };
  }, [flush, refresh]);

  if (pending === 0 && !syncing) return null;

  return (
    <div className="fixed left-1/2 top-16 z-40 -translate-x-1/2 whitespace-nowrap rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[11px] font-medium text-amber-800 shadow">
      {syncing ? "Đang đồng bộ dữ liệu ngoại tuyến..." : `${pending} bản ghi chờ đồng bộ khi có mạng`}
    </div>
  );
}
