"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  BarChart3,
  Bell,
  Boxes,
  ClipboardCheck,
  Droplets,
  FolderKanban,
  HandCoins,
  HardHat,
  LayoutDashboard,
  LogOut,
  Menu,
  Scale,
  ShieldCheck,
  ShoppingCart,
  Target,
  Users,
  UserCog,
  Wallet,
  Warehouse,
  X,
} from "lucide-react";
import { logoutAction } from "@/app/auth-actions";
import { ROLE_LABELS } from "@/lib/roles";

interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  directorOnly?: boolean;
  roles?: string[];
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: "Tổng quan & Kinh doanh",
    items: [
      { href: "/", label: "Tổng quan & P&L", icon: LayoutDashboard },
      { href: "/crm", label: "CRM & Báo giá", icon: Target, roles: ["DIRECTOR", "SALES"] },
      { href: "/projects", label: "Dự án, BOQ & Hợp đồng", icon: FolderKanban },
    ],
  },
  {
    label: "Hiện trường & Nhân sự",
    items: [
      { href: "/site-work", label: "Thi công Hàng ngày (DSR)", icon: HardHat },
      { href: "/workforce", label: "Nhân công & Đội khoán", icon: Users },
      { href: "/qaqc", label: "Form QA/QC MEPF", icon: ClipboardCheck },
      { href: "/warranty", label: "Bảo hành & Dịch vụ O&M", icon: ShieldCheck },
    ],
  },
  {
    label: "Kho & Mua sắm",
    items: [
      { href: "/warehouse", label: "Kho & Danh mục Vật tư", icon: Warehouse },
      { href: "/rfq", label: "RFQ & So sánh NCC", icon: Scale, roles: ["DIRECTOR", "PM_SITE", "WAREHOUSE", "ACCOUNTING"] },
      { href: "/procurement", label: "Mua hàng & PO", icon: ShoppingCart },
    ],
  },
  {
    label: "Tài chính & Kế toán",
    items: [
      { href: "/wallet", label: "Ví tạm ứng Kỹ sư", icon: Wallet, roles: ["DIRECTOR", "ACCOUNTING", "PM_SITE", "DESIGN", "SALES"] },
      { href: "/assets", label: "Tài sản & Khấu hao", icon: Boxes, roles: ["DIRECTOR", "ACCOUNTING"] },
      { href: "/payroll", label: "Bảng lương tháng", icon: HandCoins, roles: ["DIRECTOR", "ACCOUNTING"] },
      { href: "/reports", label: "Báo cáo & Công nợ", icon: BarChart3, roles: ["DIRECTOR", "ACCOUNTING"] },
    ],
  },
  {
    label: "Hệ thống",
    items: [
      { href: "/staff", label: "Nhân viên & Tài khoản", icon: UserCog, directorOnly: true },
    ],
  },
];

interface ErpShellProps {
  user: { name: string; email: string; role: string };
  unreadNotifications?: number;
  children: React.ReactNode;
}

export function ErpShell({ user, unreadNotifications = 0, children }: ErpShellProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  const UserFooter = () => (
    <div className="border-t border-slate-200 p-4">
      <p className="truncate text-xs font-semibold text-slate-800">{user.name}</p>
      <p className="truncate text-[11px] text-slate-500">
        {ROLE_LABELS[user.role] ?? user.role}
      </p>
      <form action={logoutAction} className="mt-2">
        <button
          type="submit"
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>Đăng xuất</span>
        </button>
      </form>
    </div>
  );

  const NavLinks = () => (
    <nav className="flex flex-1 flex-col gap-4 overflow-y-auto px-3 py-4">
      {NAV_GROUPS.map((group) => {
        const visibleItems = group.items.filter(
          (item) =>
            (!item.directorOnly || user.role === "DIRECTOR") &&
            (!item.roles || item.roles.includes(user.role))
        );
        if (visibleItems.length === 0) return null;
        return (
          <div key={group.label} className="space-y-1">
            <p className="px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {group.label}
            </p>
            {visibleItems.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                    active
                      ? "bg-emerald-600 text-white shadow-sm"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-slate-50 lg:flex">
      {/* Sidebar Desktop */}
      <aside className="no-print hidden w-64 shrink-0 border-r border-slate-200 bg-white lg:flex lg:flex-col">
        <div className="flex h-16 items-center gap-2.5 border-b border-slate-200 px-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-600 text-white">
            <Droplets className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold tracking-tight text-slate-900">
              ERPIRR
            </p>
            <p className="text-[11px] font-medium text-slate-500">
              Irrigation MEPF Suite
            </p>
          </div>
          <Link
            href="/notifications"
            className="relative rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100"
            aria-label="Thông báo"
          >
            <Bell className="h-4 w-4" />
            {unreadNotifications > 0 && (
              <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-bold text-white">
                {unreadNotifications > 99 ? "99+" : unreadNotifications}
              </span>
            )}
          </Link>
        </div>
        <NavLinks />
        <UserFooter />
      </aside>

      {/* Mobile Header */}
      <header className="no-print sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 lg:hidden">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white">
            <Droplets className="h-4 w-4" />
          </div>
          <span className="text-sm font-bold text-slate-900">ERPIRR</span>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/notifications"
            className="relative rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100"
            aria-label="Thông báo"
          >
            <Bell className="h-5 w-5" />
            {unreadNotifications > 0 && (
              <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-bold text-white">
                {unreadNotifications > 99 ? "99+" : unreadNotifications}
              </span>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100"
            aria-label="Mở menu điều hướng"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-40 bg-slate-900/30 lg:hidden">
          <div className="flex h-full w-64 flex-col bg-white shadow-xl">
            <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4">
              <span className="font-bold text-slate-900">Menu ERPIRR</span>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded p-1 text-slate-500"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <NavLinks />
            <UserFooter />
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 overflow-x-hidden">
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </div>
      </main>
    </div>
  );
}
