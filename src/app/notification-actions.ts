"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function markNotificationReadAction(formData: FormData) {
  const session = await getSession();
  if (!session) return { ok: false as const, error: "Phiên đăng nhập đã hết." };
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { ok: false as const, error: "Thiếu thông báo" };
  const notification = await prisma.notification.findUnique({ where: { id } });
  if (!notification) return { ok: false as const, error: "Không tìm thấy thông báo" };
  const belongs =
    notification.userId === session.user.id ||
    (notification.userId === null && notification.role === session.user.role);
  if (!belongs) return { ok: false as const, error: "Bạn không có quyền với thông báo này." };
  if (!notification.readAt) {
    await prisma.notification.update({ where: { id }, data: { readAt: new Date() } });
  }
  revalidatePath("/notifications");
  revalidatePath("/", "layout");
  return { ok: true as const };
}

export async function markAllNotificationsReadAction() {
  const session = await getSession();
  if (!session) return { ok: false as const, error: "Phiên đăng nhập đã hết." };
  await prisma.notification.updateMany({
    where: {
      readAt: null,
      OR: [{ userId: session.user.id }, { role: session.user.role, userId: null }],
    },
    data: { readAt: new Date() },
  });
  revalidatePath("/notifications");
  revalidatePath("/", "layout");
  return { ok: true as const };
}
