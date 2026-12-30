import Dexie, { type Table } from "dexie";

export interface OutboxItem {
  id: string;
  kind: "CLAIM" | "DSR";
  createdAt: number;
  payload: Record<string, string>;
  /** Chứng từ (ảnh đã watermark / PDF) đi kèm phiếu chi khi gửi ngoại tuyến */
  file?: Blob | null;
  fileName?: string | null;
  fileType?: string | null;
  /** Ảnh gốc trước khi đóng dấu GPS/thời gian (giữ lại để đối chiếu) */
  originalFile?: Blob | null;
  originalFileName?: string | null;
  originalFileType?: string | null;
}

class OfflineDb extends Dexie {
  outbox!: Table<OutboxItem, string>;

  constructor() {
    super("erpirr-offline");
    this.version(1).stores({
      outbox: "id, createdAt, kind",
    });
  }
}

let dbInstance: OfflineDb | null = null;

function getDb(): OfflineDb | null {
  if (typeof window === "undefined") return null;
  if (!dbInstance) dbInstance = new OfflineDb();
  return dbInstance;
}

export function newClientId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function enqueueOutbox(
  item: Omit<OutboxItem, "id" | "createdAt"> & { id?: string }
): Promise<string> {
  const db = getDb();
  if (!db) throw new Error("Hàng đợi ngoại tuyến chỉ dùng được trên trình duyệt");
  const id = item.id ?? newClientId();
  await db.outbox.put({ ...item, id, createdAt: Date.now() });
  return id;
}

export async function listOutbox(): Promise<OutboxItem[]> {
  const db = getDb();
  if (!db) return [];
  return db.outbox.orderBy("createdAt").toArray();
}

export async function removeOutboxItem(id: string): Promise<void> {
  const db = getDb();
  if (!db) return;
  await db.outbox.delete(id);
}

export async function countOutbox(): Promise<number> {
  const db = getDb();
  if (!db) return 0;
  return db.outbox.count();
}

/** Đăng ký Background Sync với Service Worker để đồng bộ cả khi đóng tab/app. */
export function registerOutboxBackgroundSync(): void {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  navigator.serviceWorker.ready
    .then((registration) => {
      const syncManager = (registration as ServiceWorkerRegistration & {
        sync?: { register: (tag: string) => Promise<void> };
      }).sync;
      if (syncManager) return syncManager.register("erpirr-outbox");
    })
    .catch(() => undefined);
}
