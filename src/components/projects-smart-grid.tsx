"use client";

import { type FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Bookmark,
  ChevronRight,
  Columns3,
  FileSpreadsheet,
  RotateCcw,
  Search,
} from "lucide-react";
import {
  type ColumnDef,
  type ExpandedState,
  type FilterFn,
  type GroupingState,
  type Row,
  type SortingState,
  type VisibilityState,
  flexRender,
  getCoreRowModel,
  getExpandedRowModel,
  getFilteredRowModel,
  getGroupedRowModel,
  getSortedRowModel,
  useReactTable,
} from "@tanstack/react-table";
import {
  deleteProjectViewAction,
  saveProjectViewAction,
} from "@/app/collaboration-actions";
import { ProjectDrawer } from "@/components/project-drawer";
import type {
  ProjectEditCustomerOption,
  ProjectEditProvinceOption,
} from "@/components/project-edit-form";
import { StatusBadge, getStatusLabel } from "@/components/status-badge";
import { formatCompactVnd, formatVnd } from "@/lib/format";
import { downloadXlsx } from "@/lib/export-client";
import type {
  ProjectOverviewRow,
  SavedProjectView,
  UserOption,
} from "@/lib/queries/erp-queries";
import { normalizeText } from "@/lib/text";

const SEGMENT_LABELS: Record<string, string> = {
  LANDSCAPE: "Cảnh quan",
  AGRICULTURE: "Nông nghiệp",
};

const COLUMN_LABELS: Record<string, string> = {
  code: "Mã dự án",
  name: "Tên dự án",
  customerName: "Chủ đầu tư",
  provinceName: "Tỉnh / Thành phố",
  segment: "Phân loại",
  status: "Trạng thái",
  contractRevenue: "Giá trị HĐ",
  totalActualCost: "Chi phí thực",
  grossProfit: "Lãi gộp",
  grossMarginPct: "Biên lãi gộp (%)",
  avgProgressPct: "Tiến độ TB (%)",
  pmName: "Phụ trách",
};

const NUMERIC_COLUMN_IDS = new Set([
  "contractRevenue",
  "totalActualCost",
  "grossProfit",
  "grossMarginPct",
  "avgProgressPct",
]);

const GROUPING_OPTIONS = [
  { value: "status", label: "Trạng thái" },
  { value: "segment", label: "Phân loại" },
  { value: "provinceName", label: "Tỉnh / Thành phố" },
  { value: "customerName", label: "Chủ đầu tư" },
];

const GROUPING_COLUMN_IDS = new Set(GROUPING_OPTIONS.map((o) => o.value));

interface ProjectGridViewConfig {
  globalFilter: string;
  status: string;
  segment: string;
  province: string;
  grouping: string;
  sorting: SortingState;
  columnVisibility: VisibilityState;
}

function parseViewConfig(json: string): ProjectGridViewConfig | null {
  try {
    const raw = JSON.parse(json) as Record<string, unknown>;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const sorting: SortingState = Array.isArray(raw.sorting)
      ? raw.sorting
          .filter(
            (item): item is { id: string; desc: boolean } =>
              !!item &&
              typeof item === "object" &&
              typeof (item as { id?: unknown }).id === "string"
          )
          .map((item) => ({ id: item.id, desc: !!item.desc }))
      : [];
    const columnVisibility: VisibilityState = {};
    if (raw.columnVisibility && typeof raw.columnVisibility === "object" && !Array.isArray(raw.columnVisibility)) {
      for (const [key, value] of Object.entries(raw.columnVisibility as Record<string, unknown>)) {
        if (typeof value === "boolean") columnVisibility[key] = value;
      }
    }
    return {
      globalFilter: typeof raw.globalFilter === "string" ? raw.globalFilter : "",
      status: typeof raw.status === "string" ? raw.status : "",
      segment: typeof raw.segment === "string" ? raw.segment : "",
      province: typeof raw.province === "string" ? raw.province : "",
      grouping:
        typeof raw.grouping === "string" && GROUPING_COLUMN_IDS.has(raw.grouping)
          ? raw.grouping
          : "",
      sorting,
      columnVisibility,
    };
  } catch {
    return null;
  }
}

function segmentLabel(value: string) {
  return SEGMENT_LABELS[value] ?? value;
}

function projectSearchText(row: ProjectOverviewRow): string {
  return normalizeText(
    [
      row.code,
      row.name,
      row.customerName,
      row.pmName ?? "",
      row.designEngineerName ?? "",
      row.provinceName ?? "",
      row.communeName ?? "",
      row.addressDetail ?? "",
      segmentLabel(row.segment),
      getStatusLabel(row.status),
    ].join(" ")
  );
}

const globalFilterFn: FilterFn<ProjectOverviewRow> = (row, _columnId, filterValue) => {
  const query = normalizeText(String(filterValue ?? ""));
  if (!query) return true;
  const haystack = projectSearchText(row.original);
  return query.split(/\s+/).every((token) => haystack.includes(token));
};

function groupDisplayValue(columnId: string, raw: unknown): string {
  const value = raw == null ? "" : String(raw);
  if (!value) return "Chưa xác định";
  if (columnId === "status") return getStatusLabel(value);
  if (columnId === "segment") return segmentLabel(value);
  return value;
}

function SortIcon({ direction }: { direction: false | "asc" | "desc" }) {
  if (direction === "asc") return <ArrowUp className="h-3.5 w-3.5" />;
  if (direction === "desc") return <ArrowDown className="h-3.5 w-3.5" />;
  return <ArrowUpDown className="h-3.5 w-3.5 opacity-40" />;
}

function ProgressBar({ value }: { value: number }) {
  const clamped = Math.min(100, Math.max(0, value));
  return (
    <div className="flex min-w-[86px] items-center gap-2">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200">
        <div
          className="h-full rounded-full bg-emerald-500"
          style={{ width: `${clamped}%` }}
        />
      </div>
      <span className="w-10 text-right text-xs tabular-nums text-slate-600">
        {value}%
      </span>
    </div>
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
  const router = useRouter();
  const [globalFilter, setGlobalFilter] = useState("");
  const [sorting, setSorting] = useState<SortingState>([]);
  const [grouping, setGrouping] = useState<GroupingState>([]);
  const [expanded, setExpanded] = useState<ExpandedState>(true);
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const [selected, setSelected] = useState<ProjectOverviewRow | null>(null);

  // Đồng bộ lại dự án đang mở drawer khi bảng nhận dữ liệu mới sau chỉnh sửa
  useEffect(() => {
    if (!selected) return;
    const fresh = rows.find((r) => r.id === selected.id);
    if (fresh && fresh !== selected) setSelected(fresh);
  }, [rows, selected]);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [viewName, setViewName] = useState("");
  const [viewShared, setViewShared] = useState(false);
  const [savingView, setSavingView] = useState(false);
  const [deletingViewId, setDeletingViewId] = useState<string | null>(null);
  const [savedViewError, setSavedViewError] = useState<string | null>(null);
  const [activeViewId, setActiveViewId] = useState<string | null>(null);

  const columns = useMemo<ColumnDef<ProjectOverviewRow>[]>(
    () => [
      {
        accessorKey: "code",
        header: "Mã CT",
        enableGrouping: false,
        cell: (info) => (
          <span className="font-mono text-xs font-bold text-emerald-700">
            {info.getValue<string>()}
          </span>
        ),
      },
      {
        accessorKey: "name",
        header: "Dự án",
        enableGrouping: false,
        cell: (info) => {
          const row = info.row.original;
          const location = [row.communeName, row.provinceName].filter(Boolean).join(", ");
          return (
            <div className="min-w-[230px] max-w-[340px]">
              <p className="truncate font-semibold text-slate-900">{info.getValue<string>()}</p>
              <p className="mt-0.5 truncate text-[11px] text-slate-500">
                {location || "Chưa gắn địa giới"}
              </p>
            </div>
          );
        },
      },
      {
        accessorKey: "customerName",
        header: "Chủ đầu tư",
        enableGrouping: true,
        cell: (info) => (
          <span className="block max-w-[180px] truncate text-slate-700">
            {info.getValue<string>()}
          </span>
        ),
      },
      {
        accessorKey: "provinceName",
        header: "Tỉnh / TP",
        enableGrouping: true,
        filterFn: "equalsString",
        cell: (info) => (
          <span className="text-slate-700">
            {info.getValue<string | null>() ?? "—"}
          </span>
        ),
      },
      {
        accessorKey: "segment",
        header: "Phân loại",
        enableGrouping: true,
        filterFn: "equalsString",
        cell: (info) => <StatusBadge value={info.getValue<string>()} />,
      },
      {
        accessorKey: "status",
        header: "Trạng thái",
        enableGrouping: true,
        filterFn: "equalsString",
        cell: (info) => <StatusBadge value={info.getValue<string>()} />,
      },
      {
        id: "contractRevenue",
        accessorFn: (row) => row.finance.contractRevenue,
        header: "Giá trị HĐ",
        enableGrouping: false,
        cell: (info) => {
          const value = info.getValue<number>();
          return (
            <span className="block text-right tabular-nums font-medium text-slate-900" title={formatVnd(value)}>
              {formatCompactVnd(value)}
            </span>
          );
        },
      },
      {
        id: "totalActualCost",
        accessorFn: (row) => row.finance.totalActualCost,
        header: "Chi phí thực",
        enableGrouping: false,
        cell: (info) => {
          const value = info.getValue<number>();
          return (
            <span className="block text-right tabular-nums text-slate-700" title={formatVnd(value)}>
              {formatCompactVnd(value)}
            </span>
          );
        },
      },
      {
        id: "grossProfit",
        accessorFn: (row) => row.finance.grossProfit,
        header: "Lãi gộp",
        enableGrouping: false,
        cell: (info) => {
          const value = info.getValue<number>();
          return (
            <span
              className={`block text-right tabular-nums font-semibold ${
                value >= 0 ? "text-emerald-700" : "text-rose-600"
              }`}
              title={formatVnd(value)}
            >
              {formatCompactVnd(value)}
            </span>
          );
        },
      },
      {
        id: "grossMarginPct",
        accessorFn: (row) => row.finance.grossMarginPct,
        header: "Biên LN",
        enableGrouping: false,
        cell: (info) => {
          const value = info.getValue<number>();
          return (
            <span
              className={`block text-right tabular-nums ${
                value >= 0 ? "text-emerald-700" : "text-rose-600"
              }`}
            >
              {value}%
            </span>
          );
        },
      },
      {
        accessorKey: "avgProgressPct",
        header: "Tiến độ",
        enableGrouping: false,
        cell: (info) => <ProgressBar value={info.getValue<number>()} />,
      },
      {
        accessorKey: "pmName",
        header: "Phụ trách",
        enableGrouping: false,
        cell: (info) => (
          <span className="block max-w-[130px] truncate text-slate-700">
            {info.getValue<string | null>() || "—"}
          </span>
        ),
      },
    ],
    []
  );

  const table = useReactTable({
    data: rows,
    columns,
    state: {
      globalFilter,
      sorting,
      grouping,
      expanded,
      columnVisibility,
    },
    onGlobalFilterChange: setGlobalFilter,
    onSortingChange: setSorting,
    onExpandedChange: setExpanded,
    onColumnVisibilityChange: setColumnVisibility,
    globalFilterFn,
    getRowId: (row) => row.id,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getGroupedRowModel: getGroupedRowModel(),
    getExpandedRowModel: getExpandedRowModel(),
    autoResetExpanded: false,
    autoResetAll: false,
  });

  const statusFilter = (table.getColumn("status")?.getFilterValue() as string | undefined) ?? "";
  const segmentFilter = (table.getColumn("segment")?.getFilterValue() as string | undefined) ?? "";
  const provinceFilter = (table.getColumn("provinceName")?.getFilterValue() as string | undefined) ?? "";
  const groupingColumn = grouping[0] ?? "";

  const statusOptions = useMemo(
    () => Array.from(new Set(rows.map((r) => r.status))).sort(),
    [rows]
  );
  const segmentOptions = useMemo(
    () => Array.from(new Set(rows.map((r) => r.segment))).sort(),
    [rows]
  );
  const provinceOptions = useMemo(
    () =>
      Array.from(new Set(rows.map((r) => r.provinceName).filter((v): v is string => !!v))).sort(
        (a, b) => a.localeCompare(b, "vi")
      ),
    [rows]
  );

  const filteredRows = table.getFilteredRowModel().rows;
  const filteredCount = filteredRows.length;
  const activeFilterCount =
    (globalFilter.trim() ? 1 : 0) +
    (statusFilter ? 1 : 0) +
    (segmentFilter ? 1 : 0) +
    (provinceFilter ? 1 : 0);

  const visibleTotals = useMemo(
    () =>
      filteredRows.reduce(
        (acc, row) => ({
          revenue: acc.revenue + row.original.finance.contractRevenue,
          cost: acc.cost + row.original.finance.totalActualCost,
          profit: acc.profit + row.original.finance.grossProfit,
        }),
        { revenue: 0, cost: 0, profit: 0 }
      ),
    [filteredRows]
  );

  const visibleColumnCount = table.getVisibleLeafColumns().length;

  function resetFilters() {
    setGlobalFilter("");
    table.getColumn("status")?.setFilterValue(undefined);
    table.getColumn("segment")?.setFilterValue(undefined);
    table.getColumn("provinceName")?.setFilterValue(undefined);
    setActiveViewId(null);
  }

  function handleGroupingChange(value: string) {
    setGrouping(value ? [value] : []);
    setExpanded(true);
  }

  function applySavedView(view: SavedProjectView) {
    setSavedViewError(null);
    const cfg = parseViewConfig(view.configJson);
    if (!cfg) {
      setSavedViewError(`Bộ lọc "${view.name}" không hợp lệ hoặc đã hỏng cấu hình.`);
      return;
    }
    setGlobalFilter(cfg.globalFilter);
    table.getColumn("status")?.setFilterValue(cfg.status || undefined);
    table.getColumn("segment")?.setFilterValue(cfg.segment || undefined);
    table.getColumn("provinceName")?.setFilterValue(cfg.province || undefined);
    setGrouping(cfg.grouping ? [cfg.grouping] : []);
    setSorting(cfg.sorting);
    setColumnVisibility(cfg.columnVisibility);
    setExpanded(true);
    setActiveViewId(view.id);
  }

  async function handleSaveView(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSavedViewError(null);
    const name = viewName.trim();
    if (name.length < 2) {
      setSavedViewError("Tên bộ lọc tối thiểu 2 ký tự");
      return;
    }
    const config: ProjectGridViewConfig = {
      globalFilter,
      status: statusFilter,
      segment: segmentFilter,
      province: provinceFilter,
      grouping: groupingColumn,
      sorting,
      columnVisibility,
    };
    const fd = new FormData();
    fd.set("name", name);
    fd.set("configJson", JSON.stringify(config));
    if (viewShared) fd.set("isShared", "on");
    setSavingView(true);
    try {
      const res = await saveProjectViewAction(fd);
      if (!res.ok) {
        setSavedViewError(res.error ?? "Không lưu được bộ lọc");
        return;
      }
      setViewName("");
      setViewShared(false);
      router.refresh();
    } finally {
      setSavingView(false);
    }
  }

  async function handleDeleteView(viewId: string) {
    setSavedViewError(null);
    setDeletingViewId(viewId);
    const fd = new FormData();
    fd.set("viewId", viewId);
    try {
      const res = await deleteProjectViewAction(fd);
      if (!res.ok) {
        setSavedViewError(res.error ?? "Không xóa được bộ lọc");
        return;
      }
      if (activeViewId === viewId) setActiveViewId(null);
      router.refresh();
    } finally {
      setDeletingViewId(null);
    }
  }

  async function handleExportExcel() {
    setExportError(null);
    setExporting(true);
    try {
      const exportRecords = table.getSortedRowModel().rows.map((row) => {
        const r = row.original;
        return {
          "Mã dự án": r.code,
          "Tên dự án": r.name,
          "Chủ đầu tư": r.customerName,
          "Phân loại": segmentLabel(r.segment),
          "Trạng thái": getStatusLabel(r.status),
          "Tỉnh/Thành phố": r.provinceName ?? "",
          "Xã/Phường": r.communeName ?? "",
          "Địa chỉ": r.addressDetail ?? "",
          "Diện tích (m²)": r.totalAreaM2,
          "Giá trị HĐ (VNĐ)": Math.round(r.finance.contractRevenue),
          "Chi phí thực (VNĐ)": Math.round(r.finance.totalActualCost),
          "Lãi gộp (VNĐ)": Math.round(r.finance.grossProfit),
          "Biên lãi gộp (%)": r.finance.grossMarginPct,
          "Dòng tiền ròng (VNĐ)": Math.round(r.finance.netCashflow),
          "Tiến độ TB (%)": r.avgProgressPct,
          "Phụ trách": r.pmName ?? "",
          "Kỹ sư thiết kế": r.designEngineerName ?? "",
        };
      });
      if (exportRecords.length === 0) {
        setExportError("Không có dòng nào để xuất theo bộ lọc hiện tại.");
        return;
      }
      const headers = Object.keys(exportRecords[0]);
      const rows = exportRecords.map((record) =>
        headers.map((header) => {
          const value = (record as Record<string, string | number>)[header];
          return value == null ? "" : value;
        })
      );
      await downloadXlsx(
        `ERPIRR-Danh-sach-du-an-${new Date().toISOString().slice(0, 10)}.xlsx`,
        "Du an",
        headers,
        rows
      );
    } catch (error) {
      setExportError(
        error instanceof Error ? error.message : "Không xuất được Excel, vui lòng thử lại."
      );
    } finally {
      setExporting(false);
    }
  }

  function renderGroupRow(row: Row<ProjectOverviewRow>) {
    const groupLabel = groupDisplayValue(groupingColumn, row.getGroupingValue(groupingColumn));
    const leafRows = row.getLeafRows();
    const revenue = leafRows.reduce((sum, r) => sum + r.original.finance.contractRevenue, 0);
    const profit = leafRows.reduce((sum, r) => sum + r.original.finance.grossProfit, 0);
    return (
      <tr key={row.id} className="border-b border-slate-200 bg-slate-100/80">
        <td colSpan={visibleColumnCount} className="px-3 py-2">
          <button
            type="button"
            onClick={row.getToggleExpandedHandler()}
            className="flex w-full items-center gap-2 text-left text-xs"
          >
            <ChevronRight
              className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${
                row.getIsExpanded() ? "rotate-90" : ""
              }`}
            />
            <span className="font-bold text-slate-800">{groupLabel}</span>
            <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600">
              {leafRows.length} dự án
            </span>
            <span className="ml-auto whitespace-nowrap text-[11px] text-slate-500">
              HĐ: <strong className="text-slate-700">{formatCompactVnd(revenue)}</strong>
              {" · "}
              Lãi gộp:{" "}
              <strong className={profit >= 0 ? "text-emerald-700" : "text-rose-600"}>
                {formatCompactVnd(profit)}
              </strong>
            </span>
          </button>
        </td>
      </tr>
    );
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-xs">
      <div className="flex flex-col gap-3 border-b border-slate-200 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[230px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={globalFilter}
              onChange={(event) => {
                setGlobalFilter(event.target.value);
                setActiveViewId(null);
              }}
              placeholder="Tìm không dấu: mã, tên, chủ đầu tư, tỉnh/xã, phụ trách..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-800 outline-none transition focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-100"
            />
          </div>
          <select
            aria-label="Lọc theo trạng thái"
            value={statusFilter}
            onChange={(event) => {
              table.getColumn("status")?.setFilterValue(event.target.value || undefined);
              setActiveViewId(null);
            }}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 outline-none focus:border-emerald-500"
          >
            <option value="">Tất cả trạng thái</option>
            {statusOptions.map((status) => (
              <option key={status} value={status}>
                {getStatusLabel(status)}
              </option>
            ))}
          </select>
          <select
            aria-label="Lọc theo phân loại"
            value={segmentFilter}
            onChange={(event) => {
              table.getColumn("segment")?.setFilterValue(event.target.value || undefined);
              setActiveViewId(null);
            }}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 outline-none focus:border-emerald-500"
          >
            <option value="">Tất cả phân loại</option>
            {segmentOptions.map((segment) => (
              <option key={segment} value={segment}>
                {segmentLabel(segment)}
              </option>
            ))}
          </select>
          <select
            aria-label="Lọc theo tỉnh thành"
            value={provinceFilter}
            onChange={(event) => {
              table.getColumn("provinceName")?.setFilterValue(event.target.value || undefined);
              setActiveViewId(null);
            }}
            className="max-w-[200px] rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 outline-none focus:border-emerald-500"
          >
            <option value="">Tất cả tỉnh / TP</option>
            {provinceOptions.map((province) => (
              <option key={province} value={province}>
                {province}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <div className="flex flex-wrap items-center gap-3">
            <span>
              Hiển thị <strong className="text-slate-800">{filteredCount}</strong> /{" "}
              {rows.length} dự án
            </span>
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
              >
                <RotateCcw className="h-3 w-3" />
                Xóa bộ lọc ({activeFilterCount})
              </button>
            )}
            {activeViewId && (
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                Đang áp dụng: {savedViews.find((v) => v.id === activeViewId)?.name ?? "bộ lọc đã lưu"}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5">
              <span className="font-medium text-slate-600">Gom nhóm:</span>
              <select
                aria-label="Gom nhóm dự án"
                value={groupingColumn}
                onChange={(event) => handleGroupingChange(event.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-emerald-500"
              >
                <option value="">Không gom nhóm</option>
                {GROUPING_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>

            <details className="relative">
              <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                <Bookmark className="h-3.5 w-3.5" />
                Bộ lọc đã lưu ({savedViews.length})
              </summary>
              <div className="absolute right-0 z-20 mt-1 w-80 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
                {savedViews.length === 0 ? (
                  <p className="px-2 py-2 text-[11px] text-slate-500">
                    Chưa có bộ lọc nào được lưu.
                  </p>
                ) : (
                  <ul className="max-h-52 space-y-1 overflow-y-auto">
                    {savedViews.map((view) => (
                      <li
                        key={view.id}
                        className="flex items-center gap-1 rounded-md hover:bg-slate-50"
                      >
                        <button
                          type="button"
                          onClick={() => applySavedView(view)}
                          className={`flex-1 rounded-md px-2 py-1.5 text-left text-xs ${
                            activeViewId === view.id
                              ? "font-semibold text-emerald-700"
                              : "text-slate-700"
                          }`}
                        >
                          <span className="block truncate">{view.name}</span>
                          <span className="block text-[10px] text-slate-400">
                            {view.ownerName}
                            {view.isShared ? " · chia sẻ" : ""}
                          </span>
                        </button>
                        {(view.isOwner || viewer.role === "DIRECTOR") && (
                          <button
                            type="button"
                            onClick={() => handleDeleteView(view.id)}
                            disabled={deletingViewId === view.id}
                            aria-label={`Xóa bộ lọc ${view.name}`}
                            className="rounded px-1.5 py-1 text-[11px] text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                          >
                            {deletingViewId === view.id ? "..." : "Xóa"}
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                <form
                  onSubmit={handleSaveView}
                  className="mt-2 space-y-2 border-t border-slate-200 pt-2"
                >
                  <input
                    value={viewName}
                    onChange={(event) => setViewName(event.target.value)}
                    maxLength={50}
                    placeholder="Lưu bộ lọc hiện tại thành..."
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-700 outline-none focus:border-emerald-500"
                  />
                  <label className="flex items-center gap-1.5 text-[11px] text-slate-600">
                    <input
                      type="checkbox"
                      checked={viewShared}
                      onChange={(event) => setViewShared(event.target.checked)}
                      className="h-3.5 w-3.5 accent-emerald-600"
                    />
                    Chia sẻ cho mọi người
                  </label>
                  <button
                    type="submit"
                    disabled={savingView}
                    className="w-full rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    {savingView ? "Đang lưu..." : "Lưu bộ lọc hiện tại"}
                  </button>
                  {savedViewError && (
                    <p className="text-[11px] font-medium text-rose-600">{savedViewError}</p>
                  )}
                </form>
              </div>
            </details>

            <details className="relative">
              <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                <Columns3 className="h-3.5 w-3.5" />
                Cột hiển thị
              </summary>
              <div className="absolute right-0 z-20 mt-1 w-56 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
                {table.getAllLeafColumns().map((column) => (
                  <label
                    key={column.id}
                    className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-xs text-slate-700 hover:bg-slate-50"
                  >
                    <input
                      type="checkbox"
                      checked={column.getIsVisible()}
                      onChange={column.getToggleVisibilityHandler()}
                      className="h-3.5 w-3.5 accent-emerald-600"
                    />
                    <span>{COLUMN_LABELS[column.id] ?? column.id}</span>
                  </label>
                ))}
                <button
                  type="button"
                  onClick={() => setColumnVisibility({})}
                  className="mt-1 w-full rounded-md border border-slate-200 px-2 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                >
                  Hiện tất cả cột
                </button>
              </div>
            </details>

            <button
              type="button"
              onClick={handleExportExcel}
              disabled={exporting || filteredCount === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              {exporting ? "Đang xuất..." : "Xuất Excel"}
            </button>
          </div>
        </div>
        {exportError && (
          <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs text-rose-700">
            {exportError}
          </p>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[1080px] border-collapse text-sm">
          <thead>
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id} className="border-b border-slate-200 bg-slate-50/80">
                {headerGroup.headers.map((header) => {
                  const isNumeric = NUMERIC_COLUMN_IDS.has(header.column.id);
                  const sorted = header.column.getIsSorted();
                  return (
                    <th
                      key={header.id}
                      scope="col"
                      className={`whitespace-nowrap px-3 py-2.5 text-[11px] font-bold uppercase tracking-wide text-slate-500 ${
                        isNumeric ? "text-right" : "text-left"
                      }`}
                    >
                      {header.isPlaceholder ? null : header.column.getCanSort() ? (
                        <button
                          type="button"
                          onClick={header.column.getToggleSortingHandler()}
                          className={`inline-flex items-center gap-1 hover:text-slate-800 ${
                            isNumeric ? "justify-end" : ""
                          }`}
                        >
                          {flexRender(header.column.columnDef.header, header.getContext())}
                          <SortIcon direction={sorted} />
                        </button>
                      ) : (
                        flexRender(header.column.columnDef.header, header.getContext())
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.length === 0 ? (
              <tr>
                <td
                  colSpan={visibleColumnCount}
                  className="px-4 py-10 text-center text-sm text-slate-500"
                >
                  Không tìm thấy dự án phù hợp bộ lọc.
                  {activeFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="ml-2 font-semibold text-emerald-700 hover:underline"
                    >
                      Xóa bộ lọc
                    </button>
                  )}
                </td>
              </tr>
            ) : (
              table.getRowModel().rows.map((row) => {
                if (row.getIsGrouped()) return renderGroupRow(row);
                return (
                  <tr
                    key={row.id}
                    onClick={() => setSelected(row.original)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        setSelected(row.original);
                      }
                    }}
                    tabIndex={0}
                    className="cursor-pointer border-b border-slate-100 transition-colors last:border-b-0 hover:bg-emerald-50/50 focus:bg-emerald-50/50 focus:outline-none"
                  >
                    {row.getVisibleCells().map((cell) => {
                      const isNumeric = NUMERIC_COLUMN_IDS.has(cell.column.id);
                      return (
                        <td
                          key={cell.id}
                          className={`px-3 py-2.5 align-middle ${
                            isNumeric ? "text-right" : ""
                          }`}
                        >
                          {cell.getIsPlaceholder()
                            ? null
                            : flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-slate-200 bg-slate-50/70 px-4 py-2.5 text-xs text-slate-600">
        <span>
          Tổng {filteredCount} dự án · Giá trị HĐ:{" "}
          <strong className="text-slate-900">{formatCompactVnd(visibleTotals.revenue)}</strong>
        </span>
        <span>
          Chi phí thực:{" "}
          <strong className="text-slate-900">{formatCompactVnd(visibleTotals.cost)}</strong>
        </span>
        <span>
          Lãi gộp:{" "}
          <strong
            className={visibleTotals.profit >= 0 ? "text-emerald-700" : "text-rose-600"}
          >
            {formatCompactVnd(visibleTotals.profit)}
          </strong>
        </span>
        <span className="ml-auto hidden text-[11px] text-slate-400 sm:inline">
          Bấm vào dòng để mở Side Drawer · Sắp xếp bằng tiêu đề cột
        </span>
      </div>

      {selected && (
        <ProjectDrawer
          project={selected}
          viewer={viewer}
          users={users}
          customers={customers}
          provinces={provinces}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}
