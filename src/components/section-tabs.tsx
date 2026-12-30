"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState, type ReactNode } from "react";

export interface SectionTab {
  id: string;
  label: string;
  content: ReactNode;
}

function UrlTabSync({
  paramName,
  validIds,
  onTabFromUrl,
}: {
  paramName: string;
  validIds: Set<string>;
  onTabFromUrl: (tabId: string) => void;
}) {
  const searchParams = useSearchParams();
  const raw = searchParams.get(paramName);
  useEffect(() => {
    if (raw && validIds.has(raw)) {
      onTabFromUrl(raw);
    }
  }, [raw, validIds, onTabFromUrl]);
  return null;
}

export function SectionTabs({
  tabs,
  initialId,
  paramName = "tab",
}: {
  tabs: SectionTab[];
  initialId?: string;
  paramName?: string;
}) {
  const fallbackId = initialId ?? tabs[0]?.id ?? "";
  const [active, setActive] = useState(fallbackId);
  const [visited, setVisited] = useState<Set<string>>(() => new Set(fallbackId ? [fallbackId] : []));
  const validIdsKey = tabs.map((t) => t.id).join("|");
  const [validIds, setValidIds] = useState<Set<string>>(() => new Set(tabs.map((t) => t.id)));

  useEffect(() => {
    setValidIds(new Set(validIdsKey ? validIdsKey.split("|") : []));
  }, [validIdsKey]);

  const activate = useCallback((id: string) => {
    setActive(id);
    setVisited((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const sp = new URLSearchParams(window.location.search);
      const next = sp.get(paramName);
      if (next && validIds.has(next)) {
        activate(next);
      } else if (fallbackId) {
        activate(fallbackId);
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [paramName, validIds, fallbackId, activate]);

  function handleSelect(id: string) {
    activate(id);
    const url = new URL(window.location.href);
    url.searchParams.set(paramName, id);
    window.history.pushState({}, "", url.toString());
  }

  const currentId = validIds.has(active) ? active : fallbackId;

  return (
    <div>
      <Suspense fallback={null}>
        <UrlTabSync paramName={paramName} validIds={validIds} onTabFromUrl={activate} />
      </Suspense>
      <div
        role="tablist"
        aria-label="Các phân mục"
        className="flex gap-1.5 overflow-x-auto border-b border-slate-200 pb-3 [scrollbar-width:thin]"
      >
        {tabs.map((t) => {
          const isActive = t.id === currentId;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`tab-${paramName}-${t.id}`}
              aria-selected={isActive}
              aria-controls={`panel-${paramName}-${t.id}`}
              onClick={() => handleSelect(t.id)}
              className={`shrink-0 whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? "bg-emerald-600 text-white shadow-xs"
                  : "border border-slate-200/80 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>
      <div className="mt-4">
        {tabs.map((t) => {
          if (!visited.has(t.id) && t.id !== currentId) return null;
          const isActive = t.id === currentId;
          return (
            <div
              key={t.id}
              role="tabpanel"
              id={`panel-${paramName}-${t.id}`}
              aria-labelledby={`tab-${paramName}-${t.id}`}
              hidden={!isActive}
              className={isActive ? "" : "hidden"}
            >
              {t.content}
            </div>
          );
        })}
      </div>
    </div>
  );
}
