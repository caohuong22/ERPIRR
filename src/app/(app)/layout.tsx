import { redirect } from "next/navigation";
import { ErpShell } from "@/components/erp-shell";
import { getSession } from "@/lib/auth";

export default async function AppLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }

  return <ErpShell user={session.user}>{children}</ErpShell>;
}
