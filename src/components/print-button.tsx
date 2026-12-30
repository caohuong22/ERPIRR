"use client";

import { Printer } from "lucide-react";

export function PrintButton({ label = "In / Xuất PDF Hồ sơ" }: { label?: string }) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="no-print inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50"
    >
      <Printer className="h-4 w-4" />
      <span>{label}</span>
    </button>
  );
}
