"use client";

import { useState, type ReactNode } from "react";

export interface SectionTab {
  id: string;
  label: string;
  content: ReactNode;
}

export function SectionTabs({
  tabs,
  initialId,
}: {
  tabs: SectionTab[];
  initialId?: string;
}) {
  const [active, setActive] = useState(initialId ?? tabs[0]?.id ?? "");
  const current = tabs.find((t) => t.id === active) ?? tabs[0];

  return (
    <div>
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {tabs.map((t) => {
          const isActive = t.id === (current?.id ?? active);
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActive(t.id)}
              className={`rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? "bg-emerald-600 text-white shadow-xs"
                  : "bg-white text-slate-600 hover:bg-slate-100"
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>
      <div className="mt-4">{current?.content}</div>
    </div>
  );
}
