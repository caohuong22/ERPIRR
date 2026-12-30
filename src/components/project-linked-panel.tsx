"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { loadProjectDrawerAction } from "@/app/collaboration-actions";
import {
  AuditTab,
  CommentsTab,
  MembersTab,
  SiteTab,
  WalletTab,
} from "@/components/project-drawer";
import type { ProjectDrawerData, UserOption } from "@/lib/queries/erp-queries";

type LinkedSection = "wallet" | "site" | "comments" | "members" | "audit";

export function ProjectLinkedPanel({
  projectId,
  projectCode,
  viewer,
  users,
}: {
  projectId: string;
  projectCode: string;
  viewer: { id: string; role: string };
  users: UserOption[];
}) {
  const [section, setSection] = useState<LinkedSection>("site");
  const [data, setData] = useState<ProjectDrawerData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    loadProjectDrawerAction(projectId)
      .then((res) => {
        if (cancelled) return;
        if (res.ok) setData(res.data);
        else setError(res.error);
      })
      .catch(() => {
        if (!cancelled) setError("Không tải được dữ liệu liên kết của dự án.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, reloadTick]);

  const sections: Array<{ id: LinkedSection; label: string }> = [
    { id: "site", label: `Nhật ký DSR & VO${data ? ` (${data.dailyReports.length}/${data.variationOrders.length})` : ""}` },
    { id: "wallet", label: `Ví tạm ứng & Chi${data ? ` (${data.advanceRequests.length + data.expenseClaims.length})` : ""}` },
    { id: "comments", label: `Bình luận${data ? ` (${data.comments.length})` : ""}` },
    { id: "members", label: `Phân công${data ? ` (${data.members.length})` : ""}` },
    { id: "audit", label: `Lịch sử${data ? ` (${data.auditLogs.length})` : ""}` },
  ];

  const enc = encodeURIComponent(projectCode);

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Dữ liệu liên kết &amp; cộng tác dự án {projectCode}
          </h3>
          <p className="text-xs text-slate-500">
            Đồng bộ trực tiếp với Drawer, Ví tạm ứng, DSR, Bình luận, Phân công thành viên và Nhật ký kiểm toán.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5 text-xs">
          <Link href={`/warehouse?tab=boq&project=${enc}`} className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100">Kho &amp; BOQ</Link>
          <Link href={`/procurement?tab=mr&project=${enc}`} className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100">Mua hàng / PO</Link>
          <Link href={`/wallet?project=${enc}`} className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100">Ví tạm ứng</Link>
          <Link href={`/site-work?q=${enc}`} className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100">DSR</Link>
          <Link href={`/qaqc?project=${enc}`} className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100">QA/QC</Link>
          <Link href={`/warranty?project=${enc}`} className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100">Bảo hành</Link>
        </div>
      </div>

      <div role="tablist" aria-label="Phân mục liên kết" className="flex gap-1.5 overflow-x-auto pb-1">
        {sections.map((s) => {
          const active = section === s.id;
          return (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSection(s.id)}
              className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                active
                  ? "bg-slate-900 text-white"
                  : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              {s.label}
            </button>
          );
        })}
      </div>

      {error && (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {error}
        </p>
      )}
      {loading && !data && (
        <p className="rounded-xl border border-dashed border-slate-200 px-3 py-8 text-center text-xs text-slate-500">
          Đang tải dữ liệu liên kết...
        </p>
      )}

      {data && section === "site" && <SiteTab data={data} projectId={projectId} />}
      {data && section === "wallet" && <WalletTab data={data} />}
      {data && section === "comments" && (
        <CommentsTab
          projectId={projectId}
          comments={data.comments}
          viewer={viewer}
          onReload={() => setReloadTick((t) => t + 1)}
        />
      )}
      {data && section === "members" && (
        <MembersTab
          projectId={projectId}
          members={data.members}
          users={users}
          viewer={viewer}
          onReload={() => setReloadTick((t) => t + 1)}
        />
      )}
      {data && section === "audit" && <AuditTab logs={data.auditLogs} />}
    </div>
  );
}
