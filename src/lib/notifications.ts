import { prisma } from "@/lib/db";

export type NotificationLevel = "INFO" | "SUCCESS" | "WARNING" | "DANGER";

export interface NotificationPayload {
  title: string;
  message: string;
  link?: string | null;
  level?: NotificationLevel;
  dedupeKey?: string | null;
}

export interface NotificationActor {
  id: string;
  role: string;
  name: string;
}

type DbLike = Pick<typeof prisma, "notification">;

/**
 * Tạo thông báo in-app cho danh sách vai trò. Mỗi vai trò nhận 1 bản ghi.
 * Bỏ qua lỗi trùng dedupeKey (P2002) để gọi lại nhiều lần vẫn an toàn.
 */
export async function notifyRoles(
  roles: string[],
  payload: NotificationPayload,
  db: DbLike = prisma
) {
  const uniqueRoles = Array.from(new Set(roles));
  for (const role of uniqueRoles) {
    const dedupeKey = payload.dedupeKey ? `${payload.dedupeKey}:${role}` : null;
    try {
      await db.notification.create({
        data: {
          role,
          title: payload.title,
          message: payload.message,
          link: payload.link ?? null,
          level: payload.level ?? "INFO",
          dedupeKey,
        },
      });
    } catch (error) {
      if ((error as { code?: string }).code !== "P2002") {
        console.error("[notifyRoles] Không gửi được thông báo:", error);
      }
    }
  }
}

export async function notifyUser(
  userId: string,
  payload: NotificationPayload,
  db: DbLike = prisma
) {
  try {
    await db.notification.create({
      data: {
        userId,
        title: payload.title,
        message: payload.message,
        link: payload.link ?? null,
        level: payload.level ?? "INFO",
        dedupeKey: payload.dedupeKey ?? null,
      },
    });
  } catch (error) {
    if ((error as { code?: string }).code !== "P2002") {
      console.error("[notifyUser] Không gửi được thông báo:", error);
    }
  }
}

export async function listNotificationsForUser(user: NotificationActor) {
  return prisma.notification.findMany({
    where: {
      OR: [{ userId: user.id }, { role: user.role, userId: null }],
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
}

export async function countUnreadNotifications(user: NotificationActor) {
  return prisma.notification.count({
    where: {
      readAt: null,
      OR: [{ userId: user.id }, { role: user.role, userId: null }],
    },
  });
}
