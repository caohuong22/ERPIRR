"use client";

import Link from "next/link";
import { useMemo } from "react";
import {
  deleteProjectViewAction,
  saveProjectViewAction,
} from "@/app/collaboration-actions";
import { ProjectDrawer } from "@/components/project-drawer";
import type {
  ProjectEditCustomerOption,
  ProjectEditProvinceOption,
} from "@/components/project-edit-form";
import {
  SmartGrid,
  type SmartGridColumn,
  type SmartGridFilter,
  type SmartGridGroupOption,
} from "@/components/smart-grid";
import { StatusBadge, getStatusLabel } from "@/components/status-badge";
import { formatCompactVnd, formatVnd } from "@/lib/format";
import type {
  ProjectOverviewRow,
  SavedProjectView,
  UserOption,
} from "@/lib/queries/erp-queries";

const SEGMENT_LABELS: Record<string, string> = {
  LANDSCAPE: "Cảnh quan",
  AGRICULTURE: "Nông nghiệp",
};

function ProgressBar({ value }: { value: number }) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div className="flex min-w-[92px] items-center gap-2">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200">
        <div
          className="h-full rounded-full bg-emerald-500 transition-all"
          style={{ width: `${clamped}%` }}
        />
      </div>
      <span className="w-10 text-right text-[11px] font-medium tabular-nums text-slate-600">
        {value}%
      </span>
    </div>
  );
}

function FinanceSummaryInline({ list }: { list: ProjectOverviewRow[] }) {
  const revenue = list.reduce((s, r) => s + r.finance.contractRevenue, 0);
  const cost = list.reduce((s, r) => s + r.finance.totalActualCost, 0);
  const profit = list.reduce((s, r) => s + r.finance.grossProfit, 0);
  return (
    <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-0.5 tabular-nums">
      <span>
        HĐ: <strong className="text-slate-900">{formatCompactVnd(revenue)}</strong>
      </span>
      <span>
        Chi: <strong className="text-slate-800">{formatCompactVnd(cost)}</strong>
      </span>
      <span>
        Lãi:{" "}
        <strong className={profit >= 0 ? "text-emerald-700" : "text-rose-600"}>
          {formatCompactVnd(profit)}
        </strong>
      </span>
    </span>
  );
}

export function ProjectsSmartGrid({
  rows,
  viewer,
  users,
  savedViews,
  customers,
  provinces,
}: {
  rows: ProjectOverviewRow[];
  viewer: { id: string; name: string; role: string };
  users: UserOption[];
  savedViews: SavedProjectView[];
  customers: ProjectEditCustomerOption[];
  provinces: ProjectEditProvinceOption[];
}) {
  const columns = useMemo<SmartGridColumn<ProjectOverviewRow>[]>(
    () => [
      {
        id: "code",
        header: "Mã CT",
        value: (r) => r.code,
        cell: (r) => (
          <Link
            href={`/projects/${r.id}`}
            onClick={(e) => e.stopPropagation()}
            className="font-mono text-xs font-bold text-emerald-700 hover:underline"
          >
            {r.code}
          </Link>
        ),
      },
      {
        id: "name",
        header: "Dự án",
        value: (r) => r.name,
        cell: (r) => {
          const location = [r.communeName, r.provinceName].filter(Boolean).join(", ");
          return (
            <div className="min-w-[230px] max-w-[340px]">
              <p className="truncate font-semibold text-slate-900">{r.name}</p>
              <p className="mt-0.5 truncate text-[11px] text-slate-500">
                {location || "Chưa gắn địa giới"}
              </p>
            </div>
          );
        },
      },
      {
        id: "customerName",
        header: "Chủ đầu tư",
        value: (r) => r.customerName,
        groupable: true,
        cell: (r) => (
          <span className="block max-w-[180px] truncate text-slate-700">{r.customerName}</span>
        ),
      },
      {
        id: "provinceName",
        header: "Tỉnh / TP",
        value: (r) => r.provinceName ?? "",
        groupable: true,
        cell: (r) => <span className="text-slate-700">{r.provinceName ?? "—"}</span>,
      },
      {
        id: "segment",
        header: "Phân loại",
        value: (r) => r.segment,
        groupable: true,
        cell: (r) => <StatusBadge value={r.segment} />,
        exportValue: (r) => SEGMENT_LABELS[r.segment] ?? r.segment,
      },
      {
        id: "status",
        header: "Trạng thái",
        value: (r) => r.status,
        groupable: true,
        cell: (r) => <StatusBadge value={r.status} />,
        exportValue: (r) => getStatusLabel(r.status),
      },
      {
        id: "contractRevenue",
        header: "Giá trị HĐ",
        value: (r) => r.finance.contractRevenue,
        numeric: true,
        cell: (r) => (
          <span
            className="block text-right font-medium tabular-nums text-slate-900"
            title={formatVnd(r.finance.contractRevenue)}
          >
            {formatCompactVnd(r.finance.contractRevenue)}
          </span>
        ),
        exportHeader: "Giá trị HĐ (VNĐ)",
        exportValue: (r) => Math.round(r.finance.contractRevenue),
      },
      {
        id: "totalActualCost",
        header: "Chi phí thực",
        value: (r) => r.finance.totalActualCost,
        numeric: true,
        cell: (r) => (
          <span
            className="block text-right tabular-nums text-slate-700"
            title={formatVnd(r.finance.totalActualCost)}
          >
            {formatCompactVnd(r.finance.totalActualCost)}
          </span>
        ),
        exportHeader: "Chi phí thực (VNĐ)",
        exportValue: (r) => Math.round(r.finance.totalActualCost),
      },
      {
        id: "grossProfit",
        header: "Lãi gộp",
        value: (r) => r.finance.grossProfit,
        numeric: true,
        cell: (r) => (
          <span
            className={`block text-right font-semibold tabular-nums ${
              r.finance.grossProfit >= 0 ? "text-emerald-700" : "text-rose-600"
            }`}
            title={formatVnd(r.finance.grossProfit)}
          >
            {formatCompactVnd(r.finance.grossProfit)}
          </span>
        ),
        exportHeader: "Lãi gộp (VNĐ)",
        exportValue: (r) => Math.round(r.finance.grossProfit),
      },
      {
        id: "grossMarginPct",
        header: "Biên LN",
        value: (r) => r.finance.grossMarginPct,
        numeric: true,
        cell: (r) => (
          <span
            className={`block text-right tabular-nums ${
              r.finance.grossMarginPct >= 0 ? "text-emerald-700" : "text-rose-600"
            }`}
          >
            {r.finance.grossMarginPct}%
          </span>
        ),
        exportHeader: "Biên lãi gộp (%)",
        exportValue: (r) => r.finance.grossMarginPct,
      },
      {
        id: "avgProgressPct",
        header: "Tiến độ",
        value: (r) => r.avgProgressPct,
        numeric: true,
        cell: (r) => <ProgressBar value={r.avgProgressPct} />,
        exportHeader: "Tiến độ TB (%)",
        exportValue: (r) => r.avgProgressPct,
      },
      {
        id: "pmName",
        header: "Phụ trách",
        value: (r) => r.pmName ?? "",
        cell: (r) => (
          <span className="block max-w-[130px] truncate text-slate-700">
            {r.pmName || "—"}
          </span>
        ),
      },
    ],
    []
  );

  const filters = useMemo<SmartGridFilter<ProjectOverviewRow>[]>(() => {
    const statuses = Array.from(new Set(rows.map((r) => r.status))).sort();
    const segments = Array.from(new Set(rows.map((r) => r.segment))).sort();
    const provincesList = Array.from(
      new Set(rows.map((r) => r.provinceName).filter((p): p is string => Boolean(p)))
    ).sort();
    return [
      {
        id: "status",
        label: "Tất cả trạng thái",
        options: statuses.map((s) => ({ value: s, label: getStatusLabel(s) })),
        value: (r) => r.status,
      },
      {
        id: "segment",
        label: "Tất cả phân loại",
        options: segments.map((s) => ({ value: s, label: SEGMENT_LABELS[s] ?? s })),
        value: (r) => r.segment,
      },
      {
        id: "province",
        label: "Tất cả tỉnh / TP",
        options: provincesList.map((p) => ({ value: p, label: p })),
        value: (r) => r.provinceName ?? "",
      },
    ];
  }, [rows]);

  const groups: SmartGridGroupOption<ProjectOverviewRow>[] = [
    { id: "status", label: "Trạng thái", format: (v) => getStatusLabel(v) },
    { id: "segment", label: "Phân loại", format: (v) => SEGMENT_LABELS[v] ?? v },
    { id: "provinceName", label: "Tỉnh / Thành phố" },
    { id: "customerName", label: "Chủ đầu tư" },
  ];

  return (
    <SmartGrid
      rows={rows}
      columns={columns}
      getRowId={(r) => r.id}
      searchText={(r) =>
        `${r.code} ${r.name} ${r.customerName} ${r.provinceName ?? ""} ${r.communeName ?? ""} ${r.pmName ?? ""} ${r.status} ${r.segment}`
      }
      searchPlaceholder="Tìm không dấu: mã CT, tên dự án, chủ đầu tư, tỉnh/xã, phụ trách..."
      filters={filters}
      groups={groups}
      exportFileName="ERPIRR-Du-an"
      viewModule="PROJECTS"
      initialViews={savedViews}
      onSaveView={saveProjectViewAction}
      onDeleteView={deleteProjectViewAction}
      minTableWidth={1120}
      emptyText="Không có dự án phù hợp bộ lọc."
      groupSummary={(leafRows) => <FinanceSummaryInline list={leafRows} />}
      footerSummary={(filtered) => (
        <>
          <span className="font-medium text-slate-700">{filtered.length} dự án</span>
          <FinanceSummaryInline list={filtered} />
          <span className="ml-auto text-[11px] text-slate-400">
            Bấm dòng để mở Side Drawer liên kết · bấm mã CT để vào hồ sơ đầy đủ
          </span>
        </>
      )}
      renderCustomDrawer={(selected, onClose) => (
        <ProjectDrawer
          project={selected}
          viewer={viewer}
          users={users}
          customers={customers}
          provinces={provinces}
          onClose={onClose}
        />
      )}
    />
  );
}
