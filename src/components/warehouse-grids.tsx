"use client";

import Link from "next/link";
import { SmartGrid, type SmartGridColumn } from "@/components/smart-grid";
import { formatCompactVnd, formatNumber, formatVnd } from "@/lib/format";

function formatDateVN(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(d);
}

export interface StockBalanceRow {
  id: string;
  warehouseCode: string;
  warehouseName: string;
  sku: string;
  itemName: string;
  category: string;
  itemType: string;
  baseUom: string;
  onHandBaseQty: number;
  reservedBaseQty: number;
  packInfo: string;
  unitCost: number;
  stockValue: number;
}

export function WarehouseStockGrid({ rows }: { rows: StockBalanceRow[] }) {
  const warehouseOptions = Array.from(new Set(rows.map((r) => r.warehouseCode)))
    .sort()
    .map((code) => {
      const row = rows.find((r) => r.warehouseCode === code);
      return { value: code, label: `${code} — ${row?.warehouseName ?? ""}` };
    });

  const columns: SmartGridColumn<StockBalanceRow>[] = [
    {
      id: "warehouseCode",
      header: "Kho",
      value: (r) => r.warehouseCode,
      groupable: true,
      cell: (r) => (
        <div>
          <p className="text-xs font-bold text-slate-800">{r.warehouseCode}</p>
          <p className="text-[11px] text-slate-500">{r.warehouseName}</p>
        </div>
      ),
      exportHeader: "Mã kho",
    },
    {
      id: "item",
      header: "SKU & Tên vật tư",
      value: (r) => `${r.sku} ${r.itemName}`,
      cell: (r) => (
        <div className="min-w-[220px]">
          <p className="font-mono text-[11px] font-bold text-emerald-700">{r.sku}</p>
          <p className="text-xs text-slate-800">{r.itemName}</p>
          <p className="text-[11px] text-slate-400">{r.category}</p>
        </div>
      ),
      exportValue: (r) => `${r.sku} — ${r.itemName}`,
    },
    {
      id: "onHandBaseQty",
      header: "Tồn khả dụng",
      value: (r) => r.onHandBaseQty,
      numeric: true,
      cell: (r) => (
        <span className="font-semibold tabular-nums text-slate-900">
          {formatNumber(r.onHandBaseQty)} {r.baseUom}
        </span>
      ),
      exportHeader: "Tồn khả dụng",
      exportValue: (r) => r.onHandBaseQty,
    },
    {
      id: "packInfo",
      header: "Quy đổi đóng gói",
      value: (r) => r.packInfo,
      cell: (r) => <span className="text-xs text-slate-600">{r.packInfo}</span>,
      exportHeader: "Quy đổi đóng gói",
    },
    {
      id: "reservedBaseQty",
      header: "Giữ chỗ dự án",
      value: (r) => r.reservedBaseQty,
      numeric: true,
      cell: (r) => (
        <span className="text-xs tabular-nums text-amber-700">
          {formatNumber(r.reservedBaseQty)} {r.baseUom}
        </span>
      ),
      exportHeader: "Giữ chỗ dự án",
      exportValue: (r) => r.reservedBaseQty,
    },
    {
      id: "unitCost",
      header: "Đơn giá vốn",
      value: (r) => r.unitCost,
      numeric: true,
      cell: (r) => <span className="text-xs tabular-nums text-slate-700">{formatVnd(r.unitCost)}</span>,
      exportHeader: "Đơn giá vốn",
      exportValue: (r) => Math.round(r.unitCost),
    },
    {
      id: "stockValue",
      header: "Giá trị tồn",
      value: (r) => r.stockValue,
      numeric: true,
      cell: (r) => (
        <span className="text-xs font-semibold tabular-nums text-emerald-700">
          {formatCompactVnd(r.stockValue)}
        </span>
      ),
      exportHeader: "Giá trị tồn",
      exportValue: (r) => Math.round(r.stockValue),
    },
  ];

  return (
    <SmartGrid
      rows={rows}
      columns={columns}
      getRowId={(r) => r.id}
      searchText={(r) =>
        `${r.warehouseCode} ${r.warehouseName} ${r.sku} ${r.itemName} ${r.category} ${r.baseUom}`
      }
      searchPlaceholder="Tìm không dấu: kho, SKU, tên vật tư, danh mục..."
      filters={[
        { id: "warehouse", label: "Tất cả kho", options: warehouseOptions, value: (r) => r.warehouseCode },
      ]}
      groups={[{ id: "warehouseCode", label: "Kho" }]}
      exportFileName="ERPIRR-Ton-kho"
      viewModule="WH_STOCK"
      emptyText="Chưa có tồn kho phù hợp."
      footerSummary={(filtered) => (
        <>
          <span>
            Tổng {filtered.length} dòng tồn kho · Giá trị tồn:{" "}
            <strong className="text-emerald-700">
              {formatCompactVnd(filtered.reduce((s, r) => s + r.stockValue, 0))}
            </strong>
          </span>
          <span className="text-[11px] text-slate-400">Bấm dòng để xem nhanh quy đổi &amp; giá trị</span>
        </>
      )}
      renderDrawerTitle={(r) => (
        <div>
          <p className="font-mono text-[11px] font-bold text-emerald-700">{r.sku}</p>
          <h2 className="text-base font-bold text-slate-900">{r.itemName}</h2>
          <p className="text-xs text-slate-500">
            {r.warehouseCode} — {r.warehouseName}
          </p>
        </div>
      )}
      renderDrawer={(r) => (
        <dl className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 text-sm">
          <div>
            <dt className="text-[11px] text-slate-500">Tồn khả dụng (UOM gốc)</dt>
            <dd className="font-bold text-slate-900">
              {formatNumber(r.onHandBaseQty)} {r.baseUom}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] text-slate-500">Quy đổi đóng gói</dt>
            <dd className="font-medium text-slate-800">{r.packInfo}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-slate-500">Giữ chỗ dự án</dt>
            <dd className="font-medium text-amber-700">
              {formatNumber(r.reservedBaseQty)} {r.baseUom}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] text-slate-500">Danh mục / Loại</dt>
            <dd className="font-medium text-slate-800">
              {r.category} · {r.itemType}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] text-slate-500">Đơn giá vốn</dt>
            <dd className="font-medium text-slate-800">{formatVnd(r.unitCost)}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-slate-500">Giá trị tồn</dt>
            <dd className="font-bold text-emerald-700">{formatVnd(r.stockValue)}</dd>
          </div>
        </dl>
      )}
    />
  );
}

export interface BoqAllowanceGridRow {
  id: string;
  projectCode: string;
  projectName: string;
  sku: string;
  name: string;
  baseUom: string;
  allowedBaseQty: number;
  issuedBaseQty: number;
  returnedBaseQty: number;
  remainingBaseQty: number;
  status: "OVER" | "NEAR" | "OK";
  utilPct: number;
}

export function BoqAllowanceGrid({
  rows,
  projects,
}: {
  rows: BoqAllowanceGridRow[];
  projects: Array<{ id: string; code: string; name: string }>;
}) {
  const statusLabels: Record<string, string> = {
    OVER: "Vượt định mức",
    NEAR: "Sắp chạm trần (≤10%)",
    OK: "Trong định mức",
  };
  const projectOptions = projects
    .filter((p) => rows.some((r) => r.projectCode === p.code))
    .map((p) => ({ value: p.code, label: `${p.code} — ${p.name}` }));

  const columns: SmartGridColumn<BoqAllowanceGridRow>[] = [
    {
      id: "projectCode",
      header: "Dự án",
      value: (r) => r.projectCode,
      groupable: true,
      cell: (r) => (
        <div className="max-w-[170px]">
          <p className="font-mono text-[11px] font-bold text-slate-800">{r.projectCode}</p>
          <p className="truncate text-[11px] text-slate-500" title={r.projectName}>
            {r.projectName}
          </p>
        </div>
      ),
    },
    {
      id: "item",
      header: "SKU & Vật tư",
      value: (r) => `${r.sku} ${r.name}`,
      cell: (r) => (
        <div className="min-w-[200px]">
          <Link
            href={`/warehouse?tab=catalog&q=${encodeURIComponent(r.sku)}`}
            onClick={(e) => e.stopPropagation()}
            className="font-mono text-[11px] font-bold text-emerald-700 hover:underline"
          >
            {r.sku}
          </Link>
          <p className="text-xs text-slate-700">{r.name}</p>
        </div>
      ),
      exportValue: (r) => `${r.sku} — ${r.name}`,
    },
    {
      id: "allowedBaseQty",
      header: "Định mức BOQ",
      value: (r) => r.allowedBaseQty,
      numeric: true,
      cell: (r) => (
        <span className="text-xs tabular-nums text-slate-700">
          {formatNumber(r.allowedBaseQty)} {r.baseUom}
        </span>
      ),
      exportValue: (r) => r.allowedBaseQty,
    },
    {
      id: "issuedBaseQty",
      header: "Đã xuất",
      value: (r) => r.issuedBaseQty,
      numeric: true,
      cell: (r) => (
        <span className="text-xs tabular-nums text-slate-700">
          {formatNumber(r.issuedBaseQty)} {r.baseUom}
        </span>
      ),
      exportValue: (r) => r.issuedBaseQty,
    },
    {
      id: "returnedBaseQty",
      header: "Hoàn trả",
      value: (r) => r.returnedBaseQty,
      numeric: true,
      cell: (r) => (
        <span className="text-xs tabular-nums text-slate-700">
          {formatNumber(r.returnedBaseQty)} {r.baseUom}
        </span>
      ),
      exportValue: (r) => r.returnedBaseQty,
    },
    {
      id: "remainingBaseQty",
      header: "Còn lại",
      value: (r) => r.remainingBaseQty,
      numeric: true,
      cell: (r) => (
        <span
          className={`text-xs font-semibold tabular-nums ${
            r.status === "OVER" ? "text-rose-600" : r.status === "NEAR" ? "text-amber-700" : "text-emerald-700"
          }`}
        >
          {formatNumber(r.remainingBaseQty)} {r.baseUom}
        </span>
      ),
      exportValue: (r) => r.remainingBaseQty,
    },
    {
      id: "status",
      header: "Trạng thái",
      value: (r) => r.status,
      groupable: true,
      cell: (r) => (
        <span
          className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
            r.status === "OVER"
              ? "border-rose-200 bg-rose-50 text-rose-700"
              : r.status === "NEAR"
                ? "border-amber-200 bg-amber-50 text-amber-700"
                : "border-emerald-200 bg-emerald-50 text-emerald-700"
          }`}
        >
          {statusLabels[r.status]}
        </span>
      ),
      exportHeader: "Trạng thái định mức",
      exportValue: (r) => statusLabels[r.status],
    },
    {
      id: "utilPct",
      header: "% Sử dụng",
      value: (r) => r.utilPct,
      numeric: true,
      cell: (r) => <span className="text-xs tabular-nums text-slate-600">{r.utilPct}%</span>,
      exportHeader: "% Sử dụng định mức",
      exportValue: (r) => r.utilPct,
    },
  ];

  return (
    <SmartGrid
      rows={rows}
      columns={columns}
      getRowId={(r) => r.id}
      searchText={(r) => `${r.projectCode} ${r.projectName} ${r.sku} ${r.name} ${r.baseUom} ${statusLabels[r.status]}`}
      searchPlaceholder="Tìm không dấu: dự án, SKU, vật tư..."
      filters={[
        { id: "project", label: "Tất cả dự án", options: projectOptions, value: (r) => r.projectCode },
        {
          id: "status",
          label: "Tất cả trạng thái",
          options: Object.entries(statusLabels).map(([value, label]) => ({ value, label })),
          value: (r) => r.status,
        },
      ]}
      groups={[
        { id: "projectCode", label: "Dự án" },
        { id: "status", label: "Trạng thái định mức", format: (v) => statusLabels[v] ?? v },
      ]}
      exportFileName="ERPIRR-Doi-soat-dinh-muc-BOQ"
      viewModule="WH_BOQ"
      emptyText="Chưa có dữ liệu BOQ để đối chiếu định mức."
      footerSummary={(filtered) => {
        const over = filtered.filter((r) => r.status === "OVER").length;
        const near = filtered.filter((r) => r.status === "NEAR").length;
        return (
          <>
            <span>
              {filtered.length} dòng ·{" "}
              <strong className={over > 0 ? "text-rose-600" : "text-slate-700"}>Vượt: {over}</strong> ·{" "}
              <strong className={near > 0 ? "text-amber-700" : "text-slate-700"}>Sắp chạm trần: {near}</strong>
            </span>
            <span className="text-[11px] text-slate-400">
              Đã cộng hao hụt &amp; rã Kit BOM; chỉ Giám đốc được ghi đè khi xuất kho.
            </span>
          </>
        );
      }}
      renderDrawerTitle={(r) => (
        <div>
          <p className="font-mono text-[11px] font-bold text-emerald-700">{r.sku}</p>
          <h2 className="text-base font-bold text-slate-900">{r.name}</h2>
          <p className="text-xs text-slate-500">
            {r.projectCode} — {r.projectName}
          </p>
        </div>
      )}
      renderDrawer={(r) => (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-500">Trạng thái định mức</span>
              <span
                className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                  r.status === "OVER"
                    ? "border-rose-200 bg-rose-50 text-rose-700"
                    : r.status === "NEAR"
                      ? "border-amber-200 bg-amber-50 text-amber-700"
                      : "border-emerald-200 bg-emerald-50 text-emerald-700"
                }`}
              >
                {statusLabels[r.status]}
              </span>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-200">
              <div
                className={`h-full rounded-full ${
                  r.status === "OVER" ? "bg-rose-500" : r.status === "NEAR" ? "bg-amber-500" : "bg-emerald-500"
                }`}
                style={{ width: `${Math.min(100, Math.max(0, r.utilPct))}%` }}
              />
            </div>
            <p className="mt-1 text-right text-[11px] text-slate-500">Đã dùng {r.utilPct}% định mức</p>
          </div>
          <dl className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 p-4 text-sm">
            <div>
              <dt className="text-[11px] text-slate-500">Định mức BOQ</dt>
              <dd className="font-semibold text-slate-900">
                {formatNumber(r.allowedBaseQty)} {r.baseUom}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-slate-500">Đã xuất</dt>
              <dd className="font-semibold text-slate-900">
                {formatNumber(r.issuedBaseQty)} {r.baseUom}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-slate-500">Hoàn trả</dt>
              <dd className="font-semibold text-slate-900">
                {formatNumber(r.returnedBaseQty)} {r.baseUom}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-slate-500">Còn lại</dt>
              <dd className={`font-bold ${r.status === "OVER" ? "text-rose-600" : "text-emerald-700"}`}>
                {formatNumber(r.remainingBaseQty)} {r.baseUom}
              </dd>
            </div>
          </dl>
        </div>
      )}
    />
  );
}

export interface MovementGridLine {
  sku: string;
  itemName: string;
  inputQty: number;
  inputUom: string;
  baseQty: number;
  totalCost: number;
  lotNo?: string | null;
  serialListJson?: string | null;
}

export interface StockMovementGridRow {
  id: string;
  docNo: string;
  movementType: string;
  movementLabel: string;
  projectCode: string;
  warehouseRoute: string;
  postedAt: string;
  totalCost: number;
  lineCount: number;
  overBoqApprovedBy: string | null;
  notes: string | null;
  createdBy: string;
  lines: MovementGridLine[];
}

const MOVEMENT_LABELS: Record<string, string> = {
  ISSUE_PROJECT: "Xuất công trình",
  RETURN_PROJECT: "Thu hồi về kho",
  GRN_PO: "Nhập kho NCC",
  TRANSFER: "Đi chuyển kho",
  ADJUST: "Kiểm kê / Điều chỉnh tồn",
};

export function StockMovementGrid({ rows }: { rows: StockMovementGridRow[] }) {
  const typeOptions = Array.from(new Set(rows.map((r) => r.movementType))).map((type) => ({
    value: type,
    label: MOVEMENT_LABELS[type] ?? type,
  }));
  const projectOptions = Array.from(new Set(rows.map((r) => r.projectCode)))
    .sort()
    .map((code) => ({ value: code, label: code === "—" ? "Kho chung" : code }));

  const columns: SmartGridColumn<StockMovementGridRow>[] = [
    {
      id: "docNo",
      header: "Số phiếu",
      value: (r) => r.docNo,
      cell: (r) => (
        <span className="font-mono text-xs font-bold text-slate-900">{r.docNo}</span>
      ),
    },
    {
      id: "movementType",
      header: "Loại phiếu",
      value: (r) => r.movementType,
      groupable: true,
      cell: (r) => (
        <span className="text-xs font-medium text-slate-700">{r.movementLabel}</span>
      ),
      exportHeader: "Loại phiếu",
      exportValue: (r) => r.movementLabel,
    },
    {
      id: "projectCode",
      header: "Dự án",
      value: (r) => r.projectCode,
      groupable: true,
      cell: (r) =>
        r.projectCode && r.projectCode !== "—" ? (
          <Link
            href={`/projects?q=${encodeURIComponent(r.projectCode)}`}
            onClick={(e) => e.stopPropagation()}
            className="font-mono text-xs font-semibold text-emerald-700 hover:underline"
          >
            {r.projectCode}
          </Link>
        ) : (
          <span className="font-mono text-xs text-slate-400">—</span>
        ),
    },
    {
      id: "warehouseRoute",
      header: "Kho xuất → nhận",
      value: (r) => r.warehouseRoute,
      cell: (r) => <span className="text-xs text-slate-600">{r.warehouseRoute}</span>,
    },
    {
      id: "postedAt",
      header: "Ngày ghi sổ",
      value: (r) => r.postedAt,
      cell: (r) => <span className="text-xs text-slate-600">{formatDateVN(r.postedAt)}</span>,
      exportHeader: "Ngày ghi sổ",
      exportValue: (r) => formatDateVN(r.postedAt),
    },
    {
      id: "lineCount",
      header: "Dòng",
      value: (r) => r.lineCount,
      numeric: true,
      cell: (r) => <span className="text-xs tabular-nums text-slate-600">{r.lineCount}</span>,
    },
    {
      id: "totalCost",
      header: "Giá trị",
      value: (r) => r.totalCost,
      numeric: true,
      cell: (r) => (
        <span className="text-xs font-semibold tabular-nums text-slate-900">
          {formatCompactVnd(r.totalCost)}
        </span>
      ),
      exportHeader: "Giá trị (VNĐ)",
      exportValue: (r) => Math.round(r.totalCost),
    },
    {
      id: "overBoq",
      header: "Ghi đè BOQ",
      value: (r) => r.overBoqApprovedBy ?? "",
      cell: (r) =>
        r.overBoqApprovedBy ? (
          <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
            Giám đốc duyệt
          </span>
        ) : (
          <span className="text-[11px] text-slate-400">—</span>
        ),
      exportHeader: "Ghi đè BOQ",
      exportValue: (r) => r.overBoqApprovedBy ?? "",
    },
  ];

  return (
    <SmartGrid
      rows={rows}
      columns={columns}
      getRowId={(r) => r.id}
      searchText={(r) =>
        `${r.docNo} ${r.movementLabel} ${r.projectCode} ${r.warehouseRoute} ${r.createdBy} ${r.notes ?? ""} ${r.lines
          .map((l) => `${l.sku} ${l.itemName}`)
          .join(" ")}`
      }
      searchPlaceholder="Tìm không dấu: số phiếu, dự án, kho, SKU, người lập..."
      filters={[
        { id: "project", label: "Tất cả dự án", options: projectOptions, value: (r) => r.projectCode },
        { id: "type", label: "Tất cả loại phiếu", options: typeOptions, value: (r) => r.movementType },
      ]}
      groups={[
        { id: "movementType", label: "Loại phiếu", format: (v) => MOVEMENT_LABELS[v] ?? v },
        { id: "projectCode", label: "Dự án" },
      ]}
      initialSorting={[{ id: "postedAt", desc: true }]}
      exportFileName="ERPIRR-Phieu-kho"
      viewModule="WH_MOVES"
      emptyText="Chưa có phiếu kho phù hợp."
      footerSummary={(filtered) => (
        <span>
          {filtered.length} phiếu · Tổng giá trị:{" "}
          <strong className="text-slate-900">
            {formatCompactVnd(filtered.reduce((s, r) => s + r.totalCost, 0))}
          </strong>
        </span>
      )}
      renderDrawerTitle={(r) => (
        <div>
          <p className="font-mono text-[11px] font-bold text-emerald-700">{r.docNo}</p>
          <h2 className="text-base font-bold text-slate-900">{r.movementLabel}</h2>
          <p className="text-xs text-slate-500">
            {r.projectCode} · {r.warehouseRoute} · {formatDateVN(r.postedAt)}
          </p>
        </div>
      )}
      renderDrawer={(r) => (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full border-collapse text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                <tr className="border-b border-slate-200">
                  <th className="px-3 py-2 text-left">Vật tư</th>
                  <th className="px-3 py-2 text-right">SL nhập</th>
                  <th className="px-3 py-2 text-right">SL gốc</th>
                  <th className="px-3 py-2 text-right">Thành tiền</th>
                </tr>
              </thead>
              <tbody>
                {r.lines.map((line, idx) => (
                  <tr key={`${line.sku}-${idx}`} className="border-b border-slate-100 last:border-b-0">
                    <td className="px-3 py-2">
                      <span className="font-mono text-[10px] font-bold text-emerald-700">{line.sku}</span>
                      <p className="text-slate-700">{line.itemName}</p>
                      {line.lotNo && <p className="text-[10px] text-sky-700">Lô: {line.lotNo}</p>}
                      {line.serialListJson && (
                        <p className="max-w-[260px] break-words text-[10px] text-slate-500">
                          Serial: {(() => {
                            try {
                              const arr = JSON.parse(line.serialListJson) as unknown;
                              return Array.isArray(arr) ? arr.join(", ") : line.serialListJson;
                            } catch {
                              return line.serialListJson;
                            }
                          })()}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                      {formatNumber(line.inputQty)} {line.inputUom}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                      {formatNumber(line.baseQty)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums font-medium text-slate-800">
                      {formatVnd(line.totalCost)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <dl className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 text-xs">
            <div>
              <dt className="text-slate-500">Người lập</dt>
              <dd className="font-medium text-slate-800">{r.createdBy}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Tổng giá trị</dt>
              <dd className="font-bold text-slate-900">{formatVnd(r.totalCost)}</dd>
            </div>
            <div className="col-span-2">
              <dt className="text-slate-500">Ghi chú</dt>
              <dd className="font-medium text-slate-800">{r.notes || "—"}</dd>
            </div>
            {r.overBoqApprovedBy && (
              <div className="col-span-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800">
                Ghi đè vượt định mức BOQ được duyệt bởi: <strong>{r.overBoqApprovedBy}</strong>
              </div>
            )}
          </dl>
        </div>
      )}
    />
  );
}
