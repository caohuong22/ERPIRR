import { redirect } from "next/navigation";
import { ActionButton } from "@/components/edit-modal";
import { getSession } from "@/lib/auth";
import { formatDateVi } from "@/lib/format";
import { listNotificationsForUser } from "@/lib/notifications";
import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "@/app/notification-actions";

export const dynamic = "force-dynamic";

const LEVEL_STYLES: Record<string, string> = {
  INFO: "border-sky-200 bg-sky-50 text-sky-800",
  SUCCESS: "border-emerald-200 bg-emerald-50 text-emerald-800",
  WARNING: "border-amber-200 bg-amber-50 text-amber-800",
  DANGER: "border-rose-200 bg-rose-50 text-rose-800",
};

export default async function NotificationsPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/notifications");
  const notifications = await listNotificationsForUser(session.user);
  const unread = notifications.filter((n) => !n.readAt);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Thông báo</h1>
          <p className="mt-1 text-sm text-slate-500">
            Thông báo nội bộ theo vai trò ({session.user.role}) — {unread.length} chưa đọc / {notifications.length} gần nhất.
          </p>
        </div>
        {unread.length > 0 && (
          <ActionButton
            action={markAllNotificationsReadAction}
            fields={{}}
            label="Đánh dấu tất cả đã đọc"
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          />
        )}
      </div>

      <div className="space-y-2.5">
        {notifications.length === 0 && (
          <p className="rounded-xl border border-dashed border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
            Chưa có thông báo nào.
          </p>
        )}
        {notifications.map((n) => (
          <div
            key={n.id}
            className={`rounded-xl border p-4 ${
              n.readAt ? "border-slate-200 bg-white" : LEVEL_STYLES[n.level] ?? LEVEL_STYLES.INFO
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-slate-900">
                  {!n.readAt && <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-rose-500" />}
                  {n.title}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-700">{n.message}</p>
                <p className="mt-1 text-[11px] text-slate-500">
                  {formatDateVi(n.createdAt)} · {n.userId ? "Gửi riêng" : `Vai trò ${n.role ?? "—"}`}
                  {n.link ? ` · Liên kết: ${n.link}` : ""}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                {n.link && (
                  <a
                    href={n.link}
                    className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Mở ngay
                  </a>
                )}
                {!n.readAt && (
                  <ActionButton
                    action={markNotificationReadAction}
                    fields={{ id: n.id }}
                    label="Đã đọc"
                    className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50"
                  />
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
