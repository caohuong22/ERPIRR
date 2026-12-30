import { redirect } from "next/navigation";
import { ErpShell } from "@/components/erp-shell";
import { getSession } from "@/lib/auth";
import { countUnreadNotifications } from "@/lib/notifications";

export default async function AppLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }
  let unreadNotifications = 0;
  try {
    unreadNotifications = await countUnreadNotifications(session.user);
  } catch {
    unreadNotifications = 0;
  }

  return (
    <ErpShell user={session.user} unreadNotifications={unreadNotifications}>
      {children}
    </ErpShell>
  );
}
