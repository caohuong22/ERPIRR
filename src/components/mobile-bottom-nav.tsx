"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FolderKanban, HardHat, LayoutDashboard, PlusCircle, Wallet } from "lucide-react";

const ITEMS = [
  { href: "/m", label: "Tổng quan", icon: LayoutDashboard, exact: true },
  { href: "/m/du-an", label: "Dự án", icon: FolderKanban },
  { href: "/m/ghi-nhat", label: "Nhật ký", icon: HardHat },
  { href: "/m/chi-phi", label: "Chi phí", icon: PlusCircle },
  { href: "/m/vi", label: "Ví", icon: Wallet },
];

export function MobileBottomNav() {
  const pathname = usePathname();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
      <div className="mx-auto grid max-w-md grid-cols-5">
        {ITEMS.map((item) => {
          const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center gap-0.5 py-2 text-[10px] font-medium ${
                active ? "text-emerald-700" : "text-slate-500"
              }`}
            >
              <Icon className="h-5 w-5" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
