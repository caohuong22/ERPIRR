const CACHE = "erpirr-mobile-v1";
const STATIC_ASSETS = ["/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(STATIC_ASSETS).catch(() => undefined))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const res = await fetch(request);
  if (res && res.ok) {
    const cache = await caches.open(CACHE);
    cache.put(request, res.clone());
  }
  return res;
}

async function networkFirstPage(request) {
  try {
    const res = await fetch(request);
    if (res && res.ok && res.type === "basic") {
      const cache = await caches.open(CACHE);
      cache.put(request, res.clone());
    }
    return res;
  } catch {
    const cached = await caches.match(request);
    if (cached) return cached;
    const fallback = await caches.match("/m");
    if (fallback) return fallback;
    return new Response("Ngoại tuyến — vui lòng thử lại khi có mạng.", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
}

// Background Sync: phát lại hàng đợi ngoại tuyến ngay cả khi tab/app đã đóng (Chrome/Android).
// iOS Safari không hỗ trợ Background Sync API — khi mở lại /m, OfflineSync sẽ flush như cũ.
self.addEventListener("sync", (event) => {
  if (event.tag === "erpirr-outbox") {
    event.waitUntil(replayOutbox());
  }
});

function openOutboxDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("erpirr-offline", 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains("outbox")) {
        req.result.createObjectStore("outbox", { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function readOutbox() {
  const db = await openOutboxDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("outbox", "readonly");
    const req = tx.objectStore("outbox").getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function deleteOutbox(id) {
  const db = await openOutboxDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("outbox", "readwrite");
    tx.objectStore("outbox").delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function blobToBase64(blob) {
  if (!blob) return null;
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

async function replayOutbox() {
  const items = await readOutbox();
  if (!items.length) return;
  const payload = [];
  for (const item of items) {
    payload.push({
      id: item.id,
      kind: item.kind,
      payload: item.payload || {},
      fileBase64: item.file ? await blobToBase64(item.file) : null,
      fileName: item.fileName || null,
      fileType: item.fileType || null,
      originalFileBase64: item.originalFile ? await blobToBase64(item.originalFile) : null,
      originalFileName: item.originalFileName || null,
      originalFileType: item.originalFileName ? item.originalFileType : null,
    });
  }
  const res = await fetch("/api/offline/sync", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ items: payload }),
  });
  if (!res.ok) throw new Error("Offline sync endpoint failed: " + res.status);
  const data = await res.json();
  for (const r of data.results || []) {
    if (r.outcome === "done" || r.outcome === "drop") {
      await deleteOutbox(r.id);
    }
  }
  if ((data.results || []).some((r) => r.outcome === "retry")) {
    throw new Error("Có bản ghi chờ thử lại");
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Không can thiệp API, dữ liệu RSC và Server Actions
  if (url.pathname.startsWith("/api/")) return;
  if (request.headers.get("RSC") === "1" || url.searchParams.has("_rsc")) return;

  // Điều hướng trang mobile: network-first, fallback cache khi mất mạng
  if (request.mode === "navigate" && url.pathname.startsWith("/m")) {
    event.respondWith(networkFirstPage(request));
    return;
  }

  // Tài nguyên tĩnh: cache-first
  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname === "/manifest.webmanifest"
  ) {
    event.respondWith(cacheFirst(request));
  }
});
