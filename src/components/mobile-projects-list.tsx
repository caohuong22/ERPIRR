"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { MapPin, Search } from "lucide-react";
import { StatusBadge } from "@/components/status-badge";
import { PROJECT_ROLE_LABELS } from "@/lib/project-roles";
import type { MobileProjectItem } from "@/lib/queries/erp-queries";
import { normalizeText } from "@/lib/text";

const RECENT_KEY = "erpirr_recent_projects_v1";

function haversineMeters(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

interface RankedProject {
  project: MobileProjectItem;
  priority: number;
  priorityLabel: string;
  distanceM: number | null;
}

export function MobileProjectsList({ projects }: { projects: MobileProjectItem[] }) {
  const [search, setSearch] = useState("");
  const [gps, setGps] = useState<{ lat: number; lng: number; accuracy: number } | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [recentIds, setRecentIds] = useState<string[]>([]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(RECENT_KEY);
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      if (Array.isArray(parsed)) {
        setRecentIds(parsed.filter((x): x is string => typeof x === "string"));
      }
    } catch {
      // ignore localStorage errors
    }
  }, []);

  function rememberRecent(id: string) {
    setRecentIds((prev) => {
      const next = [id, ...prev.filter((x) => x !== id)].slice(0, 4);
      try {
        window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }

  function requestGps() {
    setGpsError(null);
    if (!("geolocation" in navigator)) {
      setGpsError("Thiết bị/trình duyệt không hỗ trợ định vị GPS.");
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setGps({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: Math.round(position.coords.accuracy),
        });
        setGpsLoading(false);
      },
      () => {
        setGpsError("Không lấy được GPS (cần bật định vị và cấp quyền cho trình duyệt).");
        setGpsLoading(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  }

  const ranked = useMemo<RankedProject[]>(() => {
    let nearestId: string | null = null;
    let nearestDistance = Number.POSITIVE_INFINITY;
    const distanceById = new Map<string, number>();
    if (gps) {
      for (const p of projects) {
        if (p.lat == null || p.lng == null) continue;
        const d = haversineMeters(gps.lat, gps.lng, p.lat, p.lng);
        distanceById.set(p.id, d);
        if (d < nearestDistance) {
          nearestDistance = d;
          nearestId = p.id;
        }
      }
    }

    const items = projects.map<RankedProject>((p) => {
      const distanceM = distanceById.get(p.id) ?? null;
      if (distanceM != null) {
        const withinRadius = distanceM <= Math.max(p.siteRadiusM, 500);
        if (withinRadius) {
          return {
            project: p,
            priority: 1,
            priorityLabel: `GPS · trong bán kính công trình (${formatDistance(distanceM)})`,
            distanceM,
          };
        }
        if (p.id === nearestId) {
          return {
            project: p,
            priority: 1,
            priorityLabel: `GPS · gần nhất (${formatDistance(distanceM)})`,
            distanceM,
          };
        }
      }
      if (p.memberRole) {
        return {
          project: p,
          priority: 2,
          priorityLabel: `Phân công · ${PROJECT_ROLE_LABELS[p.memberRole] ?? p.memberRole}`,
          distanceM,
        };
      }
      if (recentIds.includes(p.id)) {
        return { project: p, priority: 3, priorityLabel: "Xem gần đây", distanceM };
      }
      return { project: p, priority: 4, priorityLabel: "", distanceM };
    });

    return items.sort((a, b) => {
      if (a.priority !== b.priority) return a.priority - b.priority;
      if (a.priority === 1 && a.distanceM != null && b.distanceM != null) {
        return a.distanceM - b.distanceM;
      }
      return a.project.code.localeCompare(b.project.code);
    });
  }, [projects, gps, recentIds]);

  const filtered = useMemo(() => {
    const q = normalizeText(search);
    if (!q) return ranked;
    const tokens = q.split(/\s+/);
    return ranked.filter(({ project: p }) => {
      const hay = normalizeText(
        [
          p.code,
          p.name,
          p.customerName,
          p.addressDetail ?? "",
          p.communeName ?? "",
          p.provinceName ?? "",
          p.memberRole ? PROJECT_ROLE_LABELS[p.memberRole] ?? p.memberRole : "",
        ].join(" ")
      );
      return tokens.every((token) => hay.includes(token));
    });
  }, [ranked, search]);

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Tìm không dấu: mã, tên, chủ đầu tư, tỉnh/xã..."
          className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-800 shadow-xs outline-none focus:border-emerald-500"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 text-[11px] text-slate-600">
        <button
          type="button"
          onClick={requestGps}
          disabled={gpsLoading}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          <MapPin className="h-3.5 w-3.5" />
          {gpsLoading ? "Đang định vị..." : gps ? "Cập nhật GPS" : "Dùng GPS của tôi"}
        </button>
        {gps ? (
          <span className="text-emerald-700">
            Đã định vị (±{gps.accuracy} m) — ưu tiên công trình gần bạn
          </span>
        ) : (
          <span className="text-slate-500">Chưa bật GPS — vẫn gợi ý theo phân công &amp; xem gần đây</span>
        )}
        {gpsError && <span className="w-full text-rose-600">{gpsError}</span>}
      </div>

      <p className="px-1 text-[11px] text-slate-500">
        Thứ tự gợi ý 4 tầng: <strong>GPS</strong> → <strong>Được phân công</strong> (ProjectMember) →{" "}
        <strong>Xem gần đây</strong> → <strong>Tìm kiếm không dấu</strong>.
      </p>

      {filtered.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 bg-white p-4 text-center text-xs text-slate-500">
          Không tìm thấy dự án phù hợp.
        </p>
      ) : (
        <ul className="space-y-2">
          {filtered.map(({ project: p, priorityLabel, distanceM }) => (
            <li key={p.id}>
              <Link
                href={`/m/du-an/${p.id}`}
                onClick={() => rememberRecent(p.id)}
                className="block rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs active:bg-emerald-50"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-bold text-emerald-700">{p.code}</span>
                  <div className="flex items-center gap-1.5">
                    <StatusBadge value={p.segment} />
                    <StatusBadge value={p.status} />
                  </div>
                </div>
                {priorityLabel && (
                  <p
                    className={`mt-1.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      priorityLabel.startsWith("GPS")
                        ? "bg-sky-50 text-sky-700"
                        : priorityLabel.startsWith("Phân công")
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {priorityLabel.startsWith("GPS") && <MapPin className="h-3 w-3" />}
                    {priorityLabel}
                  </p>
                )}
                <h2 className="mt-1 text-sm font-bold text-slate-900">{p.name}</h2>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {p.customerName}
                  {[p.communeName, p.provinceName].filter(Boolean).length > 0
                    ? ` · ${[p.communeName, p.provinceName].filter(Boolean).join(", ")}`
                    : ""}
                </p>
                <div className="mt-2 flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200">
                    <div
                      className="h-full rounded-full bg-emerald-500"
                      style={{ width: `${Math.min(100, Math.max(0, p.avgProgressPct))}%` }}
                    />
                  </div>
                  <span className="text-[10px] font-medium tabular-nums text-slate-500">
                    {p.avgProgressPct}%
                  </span>
                  {distanceM != null && (
                    <span className="text-[10px] text-slate-400">{formatDistance(distanceM)}</span>
                  )}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
