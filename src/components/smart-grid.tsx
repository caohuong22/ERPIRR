"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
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
  X,
} from "lucide-react";
import {
  deleteModuleViewAction,
  listModuleViewsAction,
  saveModuleViewAction,
  type SavedModuleView,
} from "@/app/saved-view-actions";
import { downloadXlsx } from "@/lib/export-client";
import {
  type ColumnDef,
  type ExpandedState,
  type GroupingState,
  type Row,
  type SortingState,
  type VisibilityState,
  flexRender,
  getCoreRowModel,
  getExpandedRowModel,
  getGroupedRowModel,
  getSortedRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { normalizeText } from "@/lib/text";

export interface SmartGridColumn<T> {
  id: string;
  header: string;
  value: (row: T) => string | number | null | undefined;
  cell?: (row: T) => ReactNode;
  numeric?: boolean;
  sortable?: boolean;
  groupable?: boolean;
  exportHeader?: string;
  exportValue?: (row: T) => string | number;
}

export interface SmartGridFilter<T> {
  id: string;
  label: string;
  options: { value: string; label: string }[];
  value: (row: T) => string;
}

export interface SmartGridGroupOption<T> {
  id: string;
  label: string;
  format?: (raw: string) => string;
}

export interface SmartGridBulkAction<T> {
  label: string;
  tone?: "primary" | "danger";
  successMessage?: string;
  action: (ids: string[]) => Promise<{ ok: boolean; error?: string; message?: string }>;
}

export interface SmartGridProps<T> {
  rows: T[];
  columns: SmartGridColumn<T>[];
  getRowId: (row: T) => string;
  searchText: (row: T) => string;
  searchPlaceholder?: string;
  filters?: SmartGridFilter<T>[];
  groups?: SmartGridGroupOption<T>[];
  initialSorting?: SortingState;
  selectable?: boolean;
  bulkActions?: SmartGridBulkAction<T>[];
  rowActions?: (row: T) => ReactNode;
  renderDrawer?: (row: T) => ReactNode;
  renderDrawerTitle?: (row: T) => ReactNode;
  renderCustomDrawer?: (row: T, onClose: () => void) => ReactNode;
  exportFileName?: string;
  emptyText?: string;
  footerSummary?: (filteredRows: T[]) => ReactNode;
  groupSummary?: (leafRows: T[]) => ReactNode;
  minTableWidth?: number;
  /** Nếu truyền mã module (VD: "WALLET_CLAIMS"), bật lưu/áp dụng bộ lọc theo user */
  viewModule?: string;
  initialViews?: SavedModuleView[];
  onSaveView?: (fd: FormData) => Promise<{ ok: boolean; error?: string; view?: SavedModuleView }>;
  onDeleteView?: (fd: FormData) => Promise<{ ok: boolean; error?: string }>;
  /** Bật đọc bộ lọc khởi tạo từ URL (?q= / ?focus= / ?project=) */
  syncUrl?: boolean;
}

function SmartGridUrlSync({
  onUrlParams,
}: {
  onUrlParams: (params: { q: string | null; project: string | null }) => void;
}) {
  const searchParams = useSearchParams();
  const q = searchParams.get("q") ?? searchParams.get("focus");
  const project = searchParams.get("project") ?? searchParams.get("projectCode");
  useEffect(() => {
    if (q || project) onUrlParams({ q, project });
  }, [q, project, onUrlParams]);
  return null;
}

interface GridViewConfig {
  search: string;
  filters: Record<string, string>;
  grouping: string;
  sorting: SortingState;
  columnVisibility: VisibilityState;
}

function parseGridViewConfig(json: string): GridViewConfig | null {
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
    const filters: Record<string, string> = {};
    if (raw.filters && typeof raw.filters === "object" && !Array.isArray(raw.filters)) {
      for (const [key, value] of Object.entries(raw.filters as Record<string, unknown>)) {
        if (typeof value === "string") filters[key] = value;
      }
    }
    return {
      search: typeof raw.search === "string" ? raw.search : "",
      filters,
      grouping: typeof raw.grouping === "string" ? raw.grouping : "",
      sorting,
      columnVisibility,
    };
  } catch {
    return null;
  }
}

function SortIcon({ direction }: { direction: false | "asc" | "desc" }) {
  if (direction === "asc") return <ArrowUp className="no-print h-3.5 w-3.5" />;
  if (direction === "desc") return <ArrowDown className="no-print h-3.5 w-3.5" />;
  return <ArrowUpDown className="no-print h-3.5 w-3.5 opacity-40" />;
}

function displayValue(value: unknown): string {
  if (value == null) return "—";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "—";
  const text = String(value);
  return text.length > 0 ? text : "—";
}

export function SmartGrid<T>({
  rows,
  columns,
  getRowId,
  searchText,
  searchPlaceholder = "Tìm không dấu...",
  filters = [],
  groups = [],
  initialSorting,
  selectable = false,
  bulkActions = [],
  rowActions,
  renderDrawer,
  renderDrawerTitle,
  renderCustomDrawer,
  exportFileName,
  emptyText = "Không có dữ liệu phù hợp bộ lọc.",
  footerSummary,
  groupSummary,
  minTableWidth = 900,
  viewModule,
  initialViews,
  onSaveView,
  onDeleteView,
  syncUrl = true,
}: SmartGridProps<T>) {
  const [search, setSearch] = useState("");
  const [filterValues, setFilterValues] = useState<Record<string, string>>({});
  const [urlHint, setUrlHint] = useState<string | null>(null);
  const [sorting, setSorting] = useState<SortingState>(initialSorting ?? []);
  const [grouping, setGrouping] = useState<GroupingState>([]);
  const [expanded, setExpanded] = useState<ExpandedState>(true);
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectedRow, setSelectedRow] = useState<T | null>(null);
  const [bulkPending, setBulkPending] = useState(false);
  const [bulkMessage, setBulkMessage] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [views, setViews] = useState<SavedModuleView[]>(initialViews ?? []);
  const [viewName, setViewName] = useState("");
  const [viewShared, setViewShared] = useState(false);
  const [activeViewId, setActiveViewId] = useState<string | null>(null);
  const [savingView, setSavingView] = useState(false);
  const [deletingViewId, setDeletingViewId] = useState<string | null>(null);
  const [savedViewError, setSavedViewError] = useState<string | null>(null);

  const hasDrawer = !!renderDrawer || !!renderCustomDrawer;

  const handleUrlParams = useCallback(
    ({ q, project }: { q: string | null; project: string | null }) => {
      const hints: string[] = [];
      if (project) {
        const projFilter = filters.find((f) => f.id === "project" || f.id === "projectCode");
        if (projFilter && projFilter.options.some((o) => o.value === project)) {
          setFilterValues((prev) => ({ ...prev, [projFilter.id]: project }));
          hints.push(`dự án ${project}`);
        } else if (!q) {
          setSearch(project);
          hints.push(`từ khóa ${project}`);
        }
      }
      if (q) {
        setSearch(q);
        hints.push(`tìm "${q}"`);
      }
      if (hints.length > 0) setUrlHint(hints.join(" · "));
    },
    [filters]
  );

  // Đồng bộ dòng đang mở drawer khi dữ liệu bảng được làm mới sau chỉnh sửa
  useEffect(() => {
    if (!selectedRow) return;
    const fresh = rows.find((r) => getRowId(r) === getRowId(selectedRow));
    if (fresh && fresh !== selectedRow) setSelectedRow(fresh);
  }, [rows, selectedRow, getRowId]);

  useEffect(() => {
    if (!viewModule || initialViews) return;
    let cancelled = false;
    listModuleViewsAction(viewModule)
      .then((res) => {
        if (!cancelled && res.ok) setViews(res.views);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [viewModule, initialViews]);

  const filteredRows = useMemo(() => {
    const q = normalizeText(search);
    const tokens = q ? q.split(/\s+/) : [];
    return rows.filter((row) => {
      for (const f of filters) {
        const selected = filterValues[f.id];
        if (selected && f.value(row) !== selected) return false;
      }
      if (tokens.length === 0) return true;
      const haystack = normalizeText(searchText(row));
      return tokens.every((token) => haystack.includes(token));
    });
  }, [rows, search, filterValues, filters, searchText]);

  const selectedVisibleIds = useMemo(
    () => filteredRows.filter((row) => selectedIds.has(getRowId(row))).map((row) => getRowId(row)),
    [filteredRows, selectedIds, getRowId]
  );
  const allVisibleSelected = filteredRows.length > 0 && selectedVisibleIds.length === filteredRows.length;

  const tableColumns = useMemo<ColumnDef<T>[]>(() => {
    const cols: ColumnDef<T>[] = [];
    if (selectable) {
      cols.push({
        id: "__select",
        header: "",
        enableSorting: false,
        enableGrouping: false,
        cell: ({ row }) => {
          if (row.getIsGrouped()) return null;
          const id = getRowId(row.original);
          return (
            <input
              type="checkbox"
              checked={selectedIds.has(id)}
              onClick={(event) => event.stopPropagation()}
              onChange={(event) => {
                const checked = event.target.checked;
                setSelectedIds((prev) => {
                  const next = new Set(prev);
                  if (checked) next.add(id);
                  else next.delete(id);
                  return next;
                });
              }}
              className="h-3.5 w-3.5 accent-emerald-600"
              aria-label="Chọn dòng"
            />
          );
        },
      });
    }
    for (const col of columns) {
      cols.push({
        id: col.id,
        accessorFn: (row) => col.value(row),
        header: col.header,
        enableSorting: col.sortable !== false,
        enableGrouping: !!col.groupable,
        cell: ({ row, getValue }) =>
          col.cell ? col.cell(row.original) : <span>{displayValue(getValue())}</span>,
      });
    }
    if (rowActions) {
      cols.push({
        id: "__actions",
        header: "Thao tác",
        enableSorting: false,
        enableGrouping: false,
        cell: ({ row }) =>
          row.getIsGrouped() ? null : (
            <div onClick={(event) => event.stopPropagation()} className="flex flex-wrap items-center gap-1">
              {rowActions(row.original)}
            </div>
          ),
      });
    }
    return cols;
  }, [columns, selectable, rowActions, getRowId, selectedIds]);

  const table = useReactTable({
    data: filteredRows,
    columns: tableColumns,
    state: { sorting, grouping, expanded, columnVisibility },
    onSortingChange: setSorting,
    onExpandedChange: setExpanded,
    onColumnVisibilityChange: setColumnVisibility,
    getRowId: (row) => getRowId(row),
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getGroupedRowModel: getGroupedRowModel(),
    getExpandedRowModel: getExpandedRowModel(),
    autoResetExpanded: false,
    autoResetAll: false,
  });

  useEffect(() => {
    if (!selectedRow || !hasDrawer) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelectedRow(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedRow, hasDrawer]);

  const numericIds = useMemo(
    () => new Set(columns.filter((c) => c.numeric).map((c) => c.id)),
    [columns]
  );
  const groupingColumn = grouping[0] ?? "";
  const groupingDef = groups.find((g) => g.id === groupingColumn);
  const visibleColumnCount = table.getVisibleLeafColumns().length;
  const activeFilterCount =
    (search.trim() ? 1 : 0) + filters.filter((f) => !!filterValues[f.id]).length;

  function resetFilters() {
    setSearch("");
    setFilterValues({});
    setBulkMessage(null);
    setActiveViewId(null);
    setUrlHint(null);
  }

  function handleGroupingChange(value: string) {
    setGrouping(value ? [value] : []);
    setExpanded(true);
    setActiveViewId(null);
  }

  function applySavedView(view: SavedModuleView) {
    setSavedViewError(null);
    const cfg = parseGridViewConfig(view.configJson);
    if (!cfg) {
      setSavedViewError(`Bộ lọc "${view.name}" không hợp lệ hoặc đã hỏng cấu hình.`);
      return;
    }
    setSearch(cfg.search);
    const nextFilters: Record<string, string> = {};
    for (const f of filters) {
      if (cfg.filters[f.id]) nextFilters[f.id] = cfg.filters[f.id];
    }
    setFilterValues(nextFilters);
    setGrouping(cfg.grouping && groups.some((g) => g.id === cfg.grouping) ? [cfg.grouping] : []);
    setSorting(cfg.sorting);
    setColumnVisibility(cfg.columnVisibility);
    setExpanded(true);
    setActiveViewId(view.id);
  }

  async function handleSaveView() {
    if (!viewModule) return;
    setSavedViewError(null);
    const name = viewName.trim();
    if (name.length < 2) {
      setSavedViewError("Tên bộ lọc tối thiểu 2 ký tự");
      return;
    }
    const config: GridViewConfig = {
      search,
      filters: filterValues,
      grouping: grouping[0] ?? "",
      sorting,
      columnVisibility,
    };
    const fd = new FormData();
    fd.set("module", viewModule);
    fd.set("name", name);
    fd.set("configJson", JSON.stringify(config));
    if (viewShared) fd.set("isShared", "on");
    setSavingView(true);
    try {
      const saveFn = onSaveView ?? saveModuleViewAction;
      const res = await saveFn(fd);
      if (!res.ok) {
        setSavedViewError(res.error ?? "Không lưu được bộ lọc");
        return;
      }
      if (res.view) {
        setViews((prev) => [...prev, res.view!]);
        setActiveViewId(res.view.id);
      }
      setViewName("");
      setViewShared(false);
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
      const deleteFn = onDeleteView ?? deleteModuleViewAction;
      const res = await deleteFn(fd);
      if (!res.ok) {
        setSavedViewError(res.error ?? "Không xóa được bộ lọc");
        return;
      }
      setViews((prev) => prev.filter((v) => v.id !== viewId));
      if (activeViewId === viewId) setActiveViewId(null);
    } finally {
      setDeletingViewId(null);
    }
  }

  function toggleSelectAll(checked: boolean) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const row of filteredRows) {
        const id = getRowId(row);
        if (checked) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  async function handleBulk(action: SmartGridBulkAction<T>) {
    if (selectedVisibleIds.length === 0) return;
    setBulkPending(true);
    setBulkMessage(null);
    try {
      const res = await action.action(selectedVisibleIds);
      if (res.ok) {
        setBulkMessage({
          tone: "ok",
          text: res.message ?? action.successMessage ?? `Đã xử lý ${selectedVisibleIds.length} dòng`,
        });
        setSelectedIds(new Set());
      } else {
        setBulkMessage({ tone: "err", text: res.error ?? "Không thực hiện được thao tác" });
      }
    } catch (error) {
      setBulkMessage({
        tone: "err",
        text: error instanceof Error ? error.message : "Có lỗi xảy ra khi thực hiện thao tác",
      });
    } finally {
      setBulkPending(false);
    }
  }

  async function handleExportExcel() {
    setExportError(null);
    setExporting(true);
    try {
      const headers = columns.map((col) => col.exportHeader ?? col.header);
      const exportRows = table.getSortedRowModel().rows.map((row) =>
        columns.map((col) => {
          const raw = col.exportValue ? col.exportValue(row.original) : col.value(row.original);
          if (raw == null) return "";
          return typeof raw === "number" ? raw : String(raw);
        })
      );
      if (exportRows.length === 0) {
        setExportError("Không có dòng nào để xuất theo bộ lọc hiện tại.");
        return;
      }
      await downloadXlsx(
        `${exportFileName ?? "ERPIRR-du-lieu"}-${new Date().toISOString().slice(0, 10)}.xlsx`,
        "DuLieu",
        headers,
        exportRows
      );
    } catch (error) {
      setExportError(
        error instanceof Error ? error.message : "Không xuất được Excel, vui lòng thử lại."
      );
    } finally {
      setExporting(false);
    }
  }

  function renderGroupRow(row: Row<T>) {
    const raw = row.getGroupingValue(groupingColumn);
    const value = raw == null ? "" : String(raw);
    const label = value
      ? groupingDef?.format
        ? groupingDef.format(value)
        : value
      : "Chưa xác định";
    const leafRows = row.getLeafRows().map((r) => r.original);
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
            <span className="font-bold text-slate-800">{label}</span>
            <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600">
              {leafRows.length} dòng
            </span>
            {groupSummary && (
              <span className="ml-auto whitespace-nowrap text-[11px] text-slate-600">
                {groupSummary(leafRows)}
              </span>
            )}
          </button>
        </td>
      </tr>
    );
  }

  return (
    <div className="print-clean rounded-xl border border-slate-200 bg-white shadow-xs">
      {syncUrl && (
        <Suspense fallback={null}>
          <SmartGridUrlSync onUrlParams={handleUrlParams} />
        </Suspense>
      )}
      <div className="no-print flex flex-col gap-2.5 border-b border-slate-200 p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[210px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setActiveViewId(null);
              }}
              placeholder={searchPlaceholder}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-800 outline-none transition focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-100"
            />
          </div>
          {filters.map((filter) => (
            <select
              key={filter.id}
              aria-label={filter.label}
              value={filterValues[filter.id] ?? ""}
              onChange={(event) => {
                const value = event.target.value;
                setFilterValues((prev) => ({ ...prev, [filter.id]: value }));
                setActiveViewId(null);
              }}
              className="max-w-[210px] rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 outline-none focus:border-emerald-500"
            >
              <option value="">{filter.label}</option>
              {filter.options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <div className="flex flex-wrap items-center gap-3">
            <span>
              Hiển thị <strong className="text-slate-800">{filteredRows.length}</strong> / {rows.length} dòng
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
            {urlHint && activeFilterCount > 0 && (
              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                Đang lọc theo liên kết: {urlHint}
              </span>
            )}
            {activeViewId && (
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                Đang áp dụng: {views.find((v) => v.id === activeViewId)?.name ?? "bộ lọc đã lưu"}
              </span>
            )}
            {selectable && filteredRows.length > 0 && (
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-slate-600">
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  onChange={(event) => toggleSelectAll(event.target.checked)}
                  className="h-3.5 w-3.5 accent-emerald-600"
                />
                Chọn tất cả dòng đang lọc
              </label>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {groups.length > 0 && (
              <label className="flex items-center gap-1.5">
                <span className="font-medium text-slate-600">Gom nhóm:</span>
                <select
                  aria-label="Gom nhóm dữ liệu"
                  value={groupingColumn}
                  onChange={(event) => handleGroupingChange(event.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-emerald-500"
                >
                  <option value="">Không gom nhóm</option>
                  {groups.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.label}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {viewModule && (
              <details className="relative">
                <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                  <Bookmark className="h-3.5 w-3.5" />
                  Bộ lọc đã lưu ({views.length})
                </summary>
                <div className="absolute right-0 z-20 mt-1 w-80 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
                  {views.length === 0 ? (
                    <p className="px-2 py-2 text-[11px] text-slate-500">Chưa có bộ lọc nào được lưu.</p>
                  ) : (
                    <ul className="max-h-52 space-y-1 overflow-y-auto">
                      {views.map((view) => (
                        <li key={view.id} className="flex items-center gap-1 rounded-md hover:bg-slate-50">
                          <button
                            type="button"
                            onClick={() => applySavedView(view)}
                            className={`flex-1 rounded-md px-2 py-1.5 text-left text-xs ${
                              activeViewId === view.id ? "font-semibold text-emerald-700" : "text-slate-700"
                            }`}
                          >
                            <span className="block truncate">{view.name}</span>
                            <span className="block text-[10px] text-slate-400">
                              {view.ownerName}
                              {view.isShared ? " · chia sẻ" : ""}
                            </span>
                          </button>
                          {view.isOwner && (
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
                  <div className="mt-2 space-y-2 border-t border-slate-200 pt-2">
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
                      type="button"
                      onClick={handleSaveView}
                      disabled={savingView}
                      className="w-full rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                    >
                      {savingView ? "Đang lưu..." : "Lưu bộ lọc hiện tại"}
                    </button>
                    {savedViewError && <p className="text-[11px] font-medium text-rose-600">{savedViewError}</p>}
                  </div>
                </div>
              </details>
            )}

            <details className="relative">
              <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                <Columns3 className="h-3.5 w-3.5" />
                Cột hiển thị
              </summary>
              <div className="absolute right-0 z-20 mt-1 w-56 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
                {table
                  .getAllLeafColumns()
                  .filter((column) => !column.id.startsWith("__"))
                  .map((column) => {
                    const meta = columns.find((c) => c.id === column.id);
                    return (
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
                        <span>{meta?.header ?? column.id}</span>
                      </label>
                    );
                  })}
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
              disabled={exporting || filteredRows.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              {exporting ? "Đang xuất..." : "Xuất Excel"}
            </button>
          </div>
        </div>

        {selectable && bulkActions.length > 0 && selectedVisibleIds.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs">
            <span className="font-semibold text-emerald-800">
              Đã chọn {selectedVisibleIds.length} dòng
            </span>
            {bulkActions.map((action) => (
              <button
                key={action.label}
                type="button"
                disabled={bulkPending}
                onClick={() => handleBulk(action)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold disabled:opacity-50 ${
                  action.tone === "danger"
                    ? "border border-rose-200 bg-white text-rose-700 hover:bg-rose-50"
                    : "bg-emerald-600 text-white hover:bg-emerald-700"
                }`}
              >
                {action.label} ({selectedVisibleIds.length})
              </button>
            ))}
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="ml-auto text-[11px] font-medium text-slate-500 hover:text-slate-800"
            >
              Bỏ chọn
            </button>
          </div>
        )}
        {bulkMessage && (
          <p
            className={`rounded-lg border px-3 py-1.5 text-xs ${
              bulkMessage.tone === "ok"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-rose-200 bg-rose-50 text-rose-700"
            }`}
          >
            {bulkMessage.text}
          </p>
        )}
        {exportError && (
          <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs text-rose-700">
            {exportError}
          </p>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm" style={{ minWidth: minTableWidth }}>
          <thead>
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id} className="border-b border-slate-200 bg-slate-50/80">
                {headerGroup.headers.map((header) => {
                  const isNumeric = numericIds.has(header.column.id);
                  const sorted = header.column.getIsSorted();
                  const isSelect = header.column.id === "__select";
                  const isActions = header.column.id === "__actions";
                  return (
                    <th
                      key={header.id}
                      scope="col"
                      className={`whitespace-nowrap px-3 py-2.5 text-[11px] font-bold uppercase tracking-wide text-slate-500 ${
                        isNumeric ? "text-right" : "text-left"
                      } ${isSelect ? "no-print w-8" : ""} ${
                        isActions
                          ? "no-print sticky right-0 z-10 bg-slate-50 shadow-[-6px_0_8px_-6px_rgba(15,23,42,0.12)]"
                          : ""
                      }`}
                    >
                      {header.isPlaceholder ? null : isSelect ? null : header.column.getCanSort() ? (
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
                <td colSpan={visibleColumnCount} className="px-4 py-10 text-center text-sm text-slate-500">
                  {emptyText}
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
                const clickable = hasDrawer;
                return (
                  <tr
                    key={row.id}
                    onClick={clickable ? () => setSelectedRow(row.original) : undefined}
                    onKeyDown={
                      clickable
                        ? (event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              if ((event.target as HTMLElement).tagName === "INPUT") return;
                              event.preventDefault();
                              setSelectedRow(row.original);
                            }
                          }
                        : undefined
                    }
                    tabIndex={clickable ? 0 : undefined}
                    className={`border-b border-slate-100 last:border-b-0 ${
                      clickable
                        ? "cursor-pointer transition-colors hover:bg-emerald-50/50 focus:bg-emerald-50/50 focus:outline-none"
                        : ""
                    }`}
                  >
                    {row.getVisibleCells().map((cell) => {
                      const isNumeric = numericIds.has(cell.column.id);
                      const isActions = cell.column.id === "__actions";
                      return (
                        <td
                          key={cell.id}
                          className={`px-3 py-2.5 align-middle ${isNumeric ? "text-right" : ""} ${
                            cell.column.id === "__select" ? "no-print w-8" : ""
                          } ${
                            isActions
                              ? "no-print sticky right-0 z-[1] bg-white shadow-[-6px_0_8px_-6px_rgba(15,23,42,0.12)]"
                              : ""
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

      {(footerSummary || filteredRows.length > 0) && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-slate-200 bg-slate-50/70 px-4 py-2.5 text-xs text-slate-600">
          {footerSummary ? (
            footerSummary(filteredRows)
          ) : (
            <span>Tổng {filteredRows.length} dòng</span>
          )}
        </div>
      )}

      {selectedRow && renderCustomDrawer && renderCustomDrawer(selectedRow, () => setSelectedRow(null))}

      {selectedRow && !renderCustomDrawer && renderDrawer && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true">
          <button
            type="button"
            aria-label="Đóng chi tiết"
            className="absolute inset-0 bg-slate-900/35 backdrop-blur-[1px]"
            onClick={() => setSelectedRow(null)}
          />
          <aside className="relative z-10 flex h-full w-full max-w-lg flex-col bg-white shadow-2xl lg:max-w-xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
              <div className="min-w-0">
                {renderDrawerTitle ? (
                  renderDrawerTitle(selectedRow)
                ) : (
                  <h2 className="text-base font-bold text-slate-900">Chi tiết</h2>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedRow(null)}
                className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100"
                aria-label="Đóng"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-5 py-4">{renderDrawer(selectedRow)}</div>
          </aside>
        </div>
      )}
    </div>
  );
}
