"use client";

import Link from "next/link";
import { ActionButton, EditModalButton, type ModalField } from "@/components/edit-modal";
import { SmartGrid, type SmartGridColumn } from "@/components/smart-grid";
import { reconcilePaymentAction, unreconcilePaymentAction } from "@/app/accounting-actions";
import {
  deleteFixedAssetAction,
  disposeFixedAssetAction,
  updateFixedAssetAction,
} from "@/app/asset-actions";
import {
  deleteLeadAction,
  deleteQuotationAction,
  updateLeadAction,
  updateLeadStageAction,
  updateQuotationStatusAction,
} from "@/app/crm-actions";
import {
  addRfqLineAction,
  addRfqQuoteAction,
  awardRfqAction,
  deleteRfqAction,
  deleteRfqLineAction,
  deleteRfqQuoteAction,
  setRfqStatusAction,
} from "@/app/rfq-actions";
import { formatCompactVnd, formatDateVi, formatNumber, formatVnd } from "@/lib/format";

/* ================== CRM GRIDS ================== */

export interface CrmLeadGridRow {
  id: string;
  leadNo: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  source: string;
  stage: string;
  lostReason?: string | null;
  expectedValue: number;
  probability: number;
  ownerName: string | null;
  nextActionDate: string | null;
  notes: string | null;
  customerId: string | null;
  customerCode: string | null;
  customerName: string | null;
  quotationCount: number;
}

const LEAD_STAGE_LABELS: Record<string, string> = {
  NEW: "Mới",
  CONTACTED: "Đã liên hệ",
  SURVEYING: "Khảo sát",
  QUOTED: "Đã báo giá",
  NEGOTIATION: "Thương lượng",
  WON: "Thắng",
  LOST: "Thua",
};
const LEAD_SOURCE_OPTIONS = [
  { value: "REFERRAL", label: "Giới thiệu" },
  { value: "WEBSITE", label: "Website" },
  { value: "FACEBOOK", label: "Facebook" },
  { value: "ZALO", label: "Zalo" },
  { value: "EVENT", label: "Sự kiện" },
  { value: "OTHER", label: "Khác" },
];
const LEAD_STAGE_OPTIONS = Object.entries(LEAD_STAGE_LABELS).map(([value, label]) => ({ value, label }));

export function CrmLeadsGrid({
  rows,
  customerOptions,
  isDirector,
}: {
  rows: CrmLeadGridRow[];
  customerOptions: Array<{ value: string; label: string }>;
  isDirector: boolean;
}) {
  const columns: SmartGridColumn<CrmLeadGridRow>[] = [
    {
      id: "leadNo",
      header: "Mã cơ hội",
      value: (r) => r.leadNo,
      cell: (r) => <span className="font-mono text-xs font-bold text-emerald-700">{r.leadNo}</span>,
    },
    {
      id: "name",
      header: "Cơ hội / Liên hệ",
      value: (r) => r.name,
      cell: (r) => (
        <div className="min-w-[210px] max-w-[300px]">
          <p className="truncate text-xs font-semibold text-slate-900">{r.name}</p>
          <p className="truncate text-[11px] text-slate-500">
            {r.contactName ? `${r.contactName} · ` : ""}
            {r.phone ?? "—"}
            {r.customerCode ? ` · KH ${r.customerCode}` : ""}
          </p>
        </div>
      ),
    },
    {
      id: "stage",
      header: "Giai đoạn",
      value: (r) => r.stage,
      groupable: true,
      cell: (r) => (
        <div>
          <span className="inline-flex rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
            {LEAD_STAGE_LABELS[r.stage] ?? r.stage}
          </span>
          {r.lostReason && <p className="mt-0.5 text-[10px] text-rose-600">{r.lostReason}</p>}
        </div>
      ),
      exportValue: (r) => LEAD_STAGE_LABELS[r.stage] ?? r.stage,
    },
    {
      id: "expectedValue",
      header: "Giá trị dự kiến",
      value: (r) => r.expectedValue,
      numeric: true,
      cell: (r) => <span className="text-xs font-semibold tabular-nums">{formatCompactVnd(r.expectedValue)}</span>,
      exportValue: (r) => Math.round(r.expectedValue),
    },
    {
      id: "probability",
      header: "Xác suất (%)",
      value: (r) => r.probability,
      numeric: true,
      cell: (r) => <span className="text-xs tabular-nums">{r.probability}%</span>,
    },
    {
      id: "ownerName",
      header: "Phụ trách",
      value: (r) => r.ownerName ?? "",
      groupable: true,
      cell: (r) => <span className="text-xs text-slate-700">{r.ownerName ?? "—"}</span>,
    },
    {
      id: "nextActionDate",
      header: "Liên hệ tiếp",
      value: (r) => r.nextActionDate ?? "",
      cell: (r) => (
        <span className="text-xs text-slate-600">
          {r.nextActionDate ? formatDateVi(r.nextActionDate) : "—"}
        </span>
      ),
      exportValue: (r) => (r.nextActionDate ? formatDateVi(r.nextActionDate) : ""),
    },
  ];

  const leadFields = (l: CrmLeadGridRow): ModalField[] => [
    { name: "name", label: "Tên khách hàng / cơ hội *", defaultValue: l.name, required: true, fullWidth: true },
    { name: "contactName", label: "Người liên hệ", defaultValue: l.contactName ?? "" },
    { name: "phone", label: "Điện thoại", defaultValue: l.phone ?? "" },
    { name: "email", label: "Email", defaultValue: l.email ?? "" },
    { name: "source", label: "Nguồn", type: "select", options: LEAD_SOURCE_OPTIONS, defaultValue: l.source },
    { name: "stage", label: "Giai đoạn", type: "select", options: LEAD_STAGE_OPTIONS, defaultValue: l.stage },
    { name: "expectedValue", label: "Giá trị dự kiến (VNĐ)", type: "number", min: 0, defaultValue: l.expectedValue },
    { name: "probability", label: "Xác suất (%)", type: "number", min: 0, max: 100, defaultValue: l.probability },
    { name: "ownerName", label: "Phụ trách", defaultValue: l.ownerName ?? "" },
    ...(l.stage === "LOST"
      ? [{ name: "lostReason", label: "Lý do trượt thầu", defaultValue: l.lostReason ?? "", fullWidth: true as const }]
      : []),
    { name: "nextActionDate", label: "Ngày liên hệ tiếp theo", type: "date", defaultValue: l.nextActionDate ? l.nextActionDate.slice(0, 10) : "" },
    { name: "customerId", label: "Khách hàng liên kết", type: "select", options: customerOptions, defaultValue: l.customerId ?? "", fullWidth: true },
    { name: "notes", label: "Ghi chú", type: "textarea", defaultValue: l.notes ?? "", fullWidth: true },
  ];

  return (
    <SmartGrid
      rows={rows}
      columns={columns}
      getRowId={(r) => r.id}
      searchText={(r) => `${r.leadNo} ${r.name} ${r.contactName ?? ""} ${r.phone ?? ""} ${r.email ?? ""} ${r.customerCode ?? ""} ${r.ownerName ?? ""}`}
      searchPlaceholder="Tìm không dấu: mã cơ hội, khách hàng, SĐT, phụ trách..."
      filters={[
        { id: "stage", label: "Tất cả giai đoạn", options: LEAD_STAGE_OPTIONS, value: (r) => r.stage },
      ]}
      groups={[
        { id: "stage", label: "Giai đoạn", format: (v) => LEAD_STAGE_LABELS[v] ?? v },
        { id: "ownerName", label: "Phụ trách" },
      ]}
      exportFileName="ERPIRR-CRM-Co-hoi"
      viewModule="CRM_LEADS"
      emptyText="Chưa có cơ hội nào."
      footerSummary={(filtered) => (
        <span>
          {filtered.length} cơ hội · Tổng dự kiến:{" "}
          <strong className="text-slate-900">
            {formatCompactVnd(filtered.reduce((s, r) => s + r.expectedValue, 0))}
          </strong>{" "}
          · Có trọng số:{" "}
          <strong className="text-sky-700">
            {formatCompactVnd(filtered.reduce((s, r) => s + (r.expectedValue * r.probability) / 100, 0))}
          </strong>
        </span>
      )}
      rowActions={(l) => (
        <>
          {l.stage !== "WON" && l.stage !== "LOST" && (
            <>
              <ActionButton
                action={updateLeadStageAction}
                fields={{ id: l.id, stage: "WON" }}
                label="Thắng"
                confirmText={`Chốt cơ hội ${l.leadNo} là THẮNG?`}
                className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
              />
              <EditModalButton
                title={`Ghi nhận trượt thầu ${l.leadNo}`}
                action={updateLeadStageAction}
                hiddenFields={{ id: l.id, stage: "LOST" }}
                fields={[
                  {
                    name: "lostReason",
                    label: "Lý do trượt thầu *",
                    type: "textarea",
                    required: true,
                    fullWidth: true,
                    placeholder: "VD: Giá cao hơn đối thủ / không đáp ứng tiến độ...",
                  },
                ]}
                triggerLabel="Thua"
                triggerClassName="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                submitLabel="Xác nhận trượt thầu"
                showIcon={false}
              />
            </>
          )}
          {l.stage === "WON" && (
            <Link
              href={`/projects?newProject=1&name=${encodeURIComponent(l.name)}${l.customerId ? `&customerId=${encodeURIComponent(l.customerId)}` : ""}`}
              className="rounded-md border border-emerald-300 bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
            >
              + Tạo dự án
            </Link>
          )}
          <EditModalButton
            title={`Sửa cơ hội ${l.leadNo}`}
            action={updateLeadAction}
            hiddenFields={{ id: l.id }}
            fields={leadFields(l)}
            triggerLabel="Sửa"
          />
          {isDirector && (
            <ActionButton
              action={deleteLeadAction}
              fields={{ id: l.id }}
              label="Xoá"
              confirmText={`Xoá cơ hội ${l.leadNo} — ${l.name}?`}
              className="rounded-md border border-rose-200 bg-white px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50"
            />
          )}
        </>
      )}
    />
  );
}

export interface CrmQuoteGridRow {
  id: string;
  quoteNo: string;
  title: string;
  amount: number;
  status: string;
  validUntil: string | null;
  customerCode: string | null;
  customerName: string | null;
  leadNo: string | null;
  projectId: string | null;
  projectCode: string | null;
}

const QUOTE_STATUS_LABELS: Record<string, string> = {
  DRAFT: "Nháp",
  SENT: "Đã gửi",
  WON: "Thắng",
  LOST: "Thua",
  EXPIRED: "Hết hiệu lực",
};
const QUOTE_STATUS_OPTIONS = Object.entries(QUOTE_STATUS_LABELS).map(([value, label]) => ({ value, label }));

export function CrmQuotesGrid({ rows }: { rows: CrmQuoteGridRow[] }) {
  const columns: SmartGridColumn<CrmQuoteGridRow>[] = [
    {
      id: "quoteNo",
      header: "Số BG",
      value: (r) => r.quoteNo,
      cell: (r) => <span className="font-mono text-xs font-bold text-emerald-700">{r.quoteNo}</span>,
    },
    {
      id: "title",
      header: "Tên báo giá",
      value: (r) => r.title,
      cell: (r) => <span className="text-xs font-semibold text-slate-900">{r.title}</span>,
    },
    {
      id: "links",
      header: "KH / Cơ hội / Dự án",
      value: (r) => `${r.customerCode ?? ""} ${r.leadNo ?? ""} ${r.projectCode ?? ""}`,
      cell: (r) => (
        <span className="text-xs text-slate-600">
          {r.customerCode ? `${r.customerCode} — ${r.customerName ?? ""}` : "—"}
          {r.leadNo ? ` · ${r.leadNo}` : ""}
          {r.projectId && r.projectCode ? (
            <>
              {" · "}
              <Link href={`/projects/${r.projectId}`} className="font-mono font-semibold text-emerald-700 hover:underline">
                {r.projectCode}
              </Link>
            </>
          ) : null}
        </span>
      ),
    },
    {
      id: "amount",
      header: "Giá trị",
      value: (r) => r.amount,
      numeric: true,
      cell: (r) => <span className="text-xs font-semibold tabular-nums">{formatVnd(r.amount)}</span>,
      exportValue: (r) => Math.round(r.amount),
    },
    {
      id: "status",
      header: "Trạng thái",
      value: (r) => r.status,
      groupable: true,
      cell: (r) => (
        <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700">
          {QUOTE_STATUS_LABELS[r.status] ?? r.status}
        </span>
      ),
      exportValue: (r) => QUOTE_STATUS_LABELS[r.status] ?? r.status,
    },
    {
      id: "validUntil",
      header: "Hiệu lực đến",
      value: (r) => r.validUntil ?? "",
      cell: (r) => <span className="text-xs text-slate-600">{r.validUntil ? formatDateVi(r.validUntil) : "—"}</span>,
      exportValue: (r) => (r.validUntil ? formatDateVi(r.validUntil) : ""),
    },
  ];

  return (
    <SmartGrid
      rows={rows}
      columns={columns}
      getRowId={(r) => r.id}
      searchText={(r) => `${r.quoteNo} ${r.title} ${r.customerCode ?? ""} ${r.customerName ?? ""} ${r.leadNo ?? ""} ${r.projectCode ?? ""}`}
      searchPlaceholder="Tìm không dấu: số BG, tên, khách hàng, cơ hội, dự án..."
      filters={[
        { id: "status", label: "Tất cả trạng thái", options: QUOTE_STATUS_OPTIONS, value: (r) => r.status },
      ]}
      groups={[{ id: "status", label: "Trạng thái", format: (v) => QUOTE_STATUS_LABELS[v] ?? v }]}
      exportFileName="ERPIRR-Bao-gia"
      viewModule="CRM_QUOTES"
      emptyText="Chưa có báo giá nào."
      rowActions={(q) => (
        <>
          <EditModalButton
            title={`Cập nhật trạng thái ${q.quoteNo}`}
            action={updateQuotationStatusAction}
            hiddenFields={{ id: q.id }}
            fields={[
              { name: "status", label: "Trạng thái *", type: "select", options: QUOTE_STATUS_OPTIONS, defaultValue: q.status, required: true, fullWidth: true },
            ]}
            triggerLabel="Đổi TT"
          />
          <ActionButton
            action={deleteQuotationAction}
            fields={{ id: q.id }}
            label="Xoá"
            confirmText={`Xoá báo giá ${q.quoteNo} — ${q.title}?`}
            className="rounded-md border border-rose-200 bg-white px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50"
          />
        </>
      )}
    />
  );
}

/* ================== ASSETS GRID ================== */

export interface AssetGridRow {
  id: string;
  assetCode: string;
  name: string;
  category: string;
  serialNo: string | null;
  purchaseDate: string;
  purchaseCost: number;
  accumulated: number;
  bookValue: number;
  monthly: number;
  usefulLifeMonths: number;
  remainingMonths: number;
  projectId: string | null;
  projectCode: string | null;
  location: string | null;
  notes: string | null;
  status: string;
  depreciationCount: number;
}

const ASSET_CAT_LABELS: Record<string, string> = {
  MACHINERY: "Máy móc / Ca máy",
  VEHICLE: "Phương tiện",
  TOOL: "Dụng cụ / Thiết bị thi công",
  IT_EQUIPMENT: "Thiết bị IT",
  OTHER: "Khác",
};

export function AssetsGrid({
  rows,
  projectOptions,
  isDirector,
}: {
  rows: AssetGridRow[];
  projectOptions: Array<{ value: string; label: string }>;
  isDirector: boolean;
}) {
  const columns: SmartGridColumn<AssetGridRow>[] = [
    {
      id: "assetCode",
      header: "Mã TS",
      value: (r) => r.assetCode,
      cell: (r) => <span className="font-mono text-xs font-bold text-emerald-700">{r.assetCode}</span>,
    },
    {
      id: "name",
      header: "Tài sản",
      value: (r) => r.name,
      cell: (r) => (
        <div className="min-w-[200px]">
          <p className="text-xs font-semibold text-slate-900">{r.name}</p>
          <p className="text-[11px] text-slate-500">
            {ASSET_CAT_LABELS[r.category] ?? r.category}
            {r.serialNo ? ` · S/N ${r.serialNo}` : ""}
          </p>
        </div>
      ),
    },
    {
      id: "projectCode",
      header: "Dự án / Vị trí",
      value: (r) => r.projectCode ?? "Công ty",
      groupable: true,
      cell: (r) => (
        <div className="text-xs">
          {r.projectId && r.projectCode ? (
            <Link href={`/projects/${r.projectId}`} className="font-mono font-semibold text-emerald-700 hover:underline">
              {r.projectCode}
            </Link>
          ) : (
            <span className="text-slate-500">Dùng chung</span>
          )}
          {r.location ? <p className="text-[11px] text-slate-400">{r.location}</p> : null}
        </div>
      ),
    },
    {
      id: "purchaseCost",
      header: "Nguyên giá",
      value: (r) => r.purchaseCost,
      numeric: true,
      cell: (r) => <span className="text-xs font-semibold tabular-nums">{formatCompactVnd(r.purchaseCost)}</span>,
      exportValue: (r) => Math.round(r.purchaseCost),
    },
    {
      id: "accumulated",
      header: "KH luỹ kế",
      value: (r) => r.accumulated,
      numeric: true,
      cell: (r) => <span className="text-xs tabular-nums text-amber-700">{formatCompactVnd(r.accumulated)}</span>,
      exportValue: (r) => Math.round(r.accumulated),
    },
    {
      id: "bookValue",
      header: "Giá trị còn lại",
      value: (r) => r.bookValue,
      numeric: true,
      cell: (r) => <span className="text-xs font-semibold tabular-nums text-sky-700">{formatCompactVnd(r.bookValue)}</span>,
      exportValue: (r) => Math.round(r.bookValue),
    },
    {
      id: "monthly",
      header: "KH/tháng",
      value: (r) => r.monthly,
      numeric: true,
      cell: (r) => (
        <span className="text-xs tabular-nums">
          {formatCompactVnd(r.monthly)} ({r.remainingMonths}t)
        </span>
      ),
      exportValue: (r) => Math.round(r.monthly),
    },
    {
      id: "status",
      header: "Trạng thái",
      value: (r) => r.status,
      groupable: true,
      cell: (r) => (
        <span
          className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
            r.status === "ACTIVE"
              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
              : "border-slate-200 bg-slate-100 text-slate-600"
          }`}
        >
          {r.status === "ACTIVE" ? "Đang dùng" : "Đã thanh lý"}
        </span>
      ),
    },
  ];

  const projectOpts = Array.from(new Set(rows.map((r) => r.projectCode ?? "Công ty"))).map((v) => ({ value: v, label: v }));

  return (
    <SmartGrid
      rows={rows}
      columns={columns}
      getRowId={(r) => r.id}
      searchText={(r) => `${r.assetCode} ${r.name} ${r.serialNo ?? ""} ${r.projectCode ?? ""} ${r.location ?? ""}`}
      searchPlaceholder="Tìm không dấu: mã TS, tên, serial, dự án, vị trí..."
      filters={[
        { id: "status", label: "Tất cả trạng thái", options: [{ value: "ACTIVE", label: "Đang dùng" }, { value: "DISPOSED", label: "Đã thanh lý" }], value: (r) => r.status },
        { id: "project", label: "Tất cả dự án", options: projectOpts, value: (r) => r.projectCode ?? "Công ty" },
      ]}
      groups={[
        { id: "projectCode", label: "Dự án" },
        { id: "status", label: "Trạng thái" },
      ]}
      exportFileName="ERPIRR-Tai-san-co-dinh"
      viewModule="ASSETS"
      emptyText="Chưa có tài sản cố định nào."
      footerSummary={(filtered) => (
        <span>
          {filtered.length} tài sản · Nguyên giá:{" "}
          <strong>{formatCompactVnd(filtered.reduce((s, r) => s + r.purchaseCost, 0))}</strong> · Còn lại:{" "}
          <strong className="text-sky-700">{formatCompactVnd(filtered.reduce((s, r) => s + r.bookValue, 0))}</strong>
        </span>
      )}
      rowActions={(a) => (
        <>
          <EditModalButton
            title={`Sửa tài sản ${a.assetCode}`}
            action={updateFixedAssetAction}
            hiddenFields={{ id: a.id }}
            fields={[
              { name: "name", label: "Tên tài sản *", defaultValue: a.name, required: true, fullWidth: true },
              { name: "serialNo", label: "Số serial", defaultValue: a.serialNo ?? "" },
              { name: "location", label: "Vị trí", defaultValue: a.location ?? "" },
              { name: "projectId", label: "Dự án gắn chi phí", type: "select", options: projectOptions, defaultValue: a.projectId ?? "", fullWidth: true },
              { name: "notes", label: "Ghi chú", type: "textarea", defaultValue: a.notes ?? "", fullWidth: true },
            ]}
            triggerLabel="Sửa"
          />
          {a.status === "ACTIVE" && (
            <EditModalButton
              title={`Thanh lý ${a.assetCode}`}
              description={`${a.name} — giá trị còn lại ${formatVnd(a.bookValue)}`}
              action={disposeFixedAssetAction}
              hiddenFields={{ id: a.id }}
              fields={[{ name: "note", label: "Lý do / ghi chú thanh lý", fullWidth: true }]}
              triggerLabel="Thanh lý"
              triggerClassName="rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-700 hover:bg-amber-100"
              submitLabel="Xác nhận thanh lý"
              showIcon={false}
            />
          )}
          {isDirector && a.depreciationCount === 0 && (
            <ActionButton
              action={deleteFixedAssetAction}
              fields={{ id: a.id }}
              label="Xoá"
              confirmText={`Xoá tài sản ${a.assetCode} — ${a.name}?`}
              className="rounded-md border border-rose-200 bg-white px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50"
            />
          )}
        </>
      )}
    />
  );
}

/* ================== BANK RECONCILIATION GRID ================== */

export interface BankReconRow {
  id: string;
  paymentNo: string;
  paymentDate: string;
  direction: string;
  projectCode: string;
  targetName: string;
  referenceDocNo: string | null;
  paymentMethod: string;
  amount: number;
  notes: string | null;
  bankRef: string | null;
  reconciledAt: string | null;
  reconciledBy: string | null;
}

const DIRECTION_LABELS: Record<string, string> = {
  INBOUND_AR: "Thu (AR)",
  OUTBOUND_AP: "Chi (AP)",
};

export function BankReconGrid({ rows, todayIso }: { rows: BankReconRow[]; todayIso: string }) {
  const projectOpts = Array.from(new Set(rows.map((r) => r.projectCode))).sort().map((v) => ({ value: v, label: v }));
  const columns: SmartGridColumn<BankReconRow>[] = [
    {
      id: "paymentNo",
      header: "Số phiếu",
      value: (r) => r.paymentNo,
      cell: (r) => <span className="font-mono text-xs font-bold text-slate-900">{r.paymentNo}</span>,
    },
    {
      id: "paymentDate",
      header: "Ngày",
      value: (r) => r.paymentDate,
      cell: (r) => <span className="text-xs text-slate-600">{formatDateVi(r.paymentDate)}</span>,
      exportValue: (r) => formatDateVi(r.paymentDate),
    },
    {
      id: "direction",
      header: "Loại",
      value: (r) => r.direction,
      groupable: true,
      cell: (r) => (
        <span
          className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
            r.direction === "INBOUND_AR"
              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
              : "border-rose-200 bg-rose-50 text-rose-700"
          }`}
        >
          {DIRECTION_LABELS[r.direction] ?? r.direction}
        </span>
      ),
      exportValue: (r) => DIRECTION_LABELS[r.direction] ?? r.direction,
    },
    {
      id: "projectCode",
      header: "Dự án",
      value: (r) => r.projectCode,
      groupable: true,
      cell: (r) => (
        <Link
          href={`/projects?q=${encodeURIComponent(r.projectCode)}`}
          className="font-mono text-xs font-semibold text-emerald-700 hover:underline"
        >
          {r.projectCode}
        </Link>
      ),
    },
    {
      id: "target",
      header: "Đối tượng / Chứng từ",
      value: (r) => `${r.targetName} ${r.referenceDocNo ?? ""}`,
      cell: (r) => (
        <div className="max-w-[260px] text-xs text-slate-700">
          <span>{r.targetName}</span>
          {r.referenceDocNo ? <span className="ml-1 font-mono text-[11px] text-slate-500">· {r.referenceDocNo}</span> : null}
          {r.notes ? <p className="truncate text-[11px] text-slate-400">{r.notes}</p> : null}
        </div>
      ),
    },
    {
      id: "amount",
      header: "Số tiền",
      value: (r) => (r.direction === "INBOUND_AR" ? r.amount : -r.amount),
      numeric: true,
      cell: (r) => (
        <span className={`text-xs font-semibold tabular-nums ${r.direction === "INBOUND_AR" ? "text-emerald-700" : "text-rose-600"}`}>
          {formatVnd(r.amount)}
        </span>
      ),
      exportValue: (r) => (r.direction === "INBOUND_AR" ? Math.round(r.amount) : -Math.round(r.amount)),
    },
    {
      id: "reconciled",
      header: "Đối chiếu NH",
      value: (r) => (r.reconciledAt ? "RECONCILED" : "PENDING"),
      groupable: true,
      cell: (r) =>
        r.reconciledAt ? (
          <div className="text-xs">
            <p className="font-semibold text-emerald-700">Đã ĐC {formatDateVi(r.reconciledAt)}</p>
            <p className="text-[11px] text-slate-500">
              {r.bankRef ? `${r.bankRef} · ` : ""}
              {r.reconciledBy}
            </p>
          </div>
        ) : (
          <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] text-amber-700">
            Chờ đối chiếu
          </span>
        ),
      exportValue: (r) => (r.reconciledAt ? `${formatDateVi(r.reconciledAt)} ${r.bankRef ?? ""}`.trim() : "Chờ ĐC"),
    },
  ];

  return (
    <SmartGrid
      rows={rows}
      columns={columns}
      getRowId={(r) => r.id}
      searchText={(r) => `${r.paymentNo} ${r.projectCode} ${r.targetName} ${r.referenceDocNo ?? ""} ${r.bankRef ?? ""} ${r.notes ?? ""}`}
      searchPlaceholder="Tìm không dấu: số phiếu, dự án, đối tượng, chứng từ, mã GD NH..."
      filters={[
        {
          id: "reconStatus",
          label: "Tất cả đối chiếu",
          options: [
            { value: "PENDING", label: "Chờ đối chiếu" },
            { value: "RECONCILED", label: "Đã đối chiếu" },
          ],
          value: (r) => (r.reconciledAt ? "RECONCILED" : "PENDING"),
        },
        { id: "direction", label: "Thu / Chi", options: [{ value: "INBOUND_AR", label: "Thu (AR)" }, { value: "OUTBOUND_AP", label: "Chi (AP)" }], value: (r) => r.direction },
        { id: "project", label: "Tất cả dự án", options: projectOpts, value: (r) => r.projectCode },
      ]}
      groups={[
        { id: "direction", label: "Thu / Chi", format: (v) => DIRECTION_LABELS[v] ?? v },
        { id: "projectCode", label: "Dự án" },
        { id: "reconciled", label: "Trạng thái ĐC", format: (v) => (v === "RECONCILED" ? "Đã đối chiếu" : "Chờ đối chiếu") },
      ]}
      exportFileName="ERPIRR-Doi-chieu-ngan-hang"
      viewModule="REPORTS_BANK"
      emptyText="Chưa có phiếu thu/chi nào."
      rowActions={(p) =>
        p.reconciledAt ? (
          <ActionButton
            action={unreconcilePaymentAction}
            fields={{ paymentId: p.id }}
            label="Bỏ ĐC"
            confirmText={`Bỏ đối chiếu ngân hàng phiếu ${p.paymentNo}?`}
            className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
          />
        ) : (
          <EditModalButton
            title={`Đối chiếu ngân hàng ${p.paymentNo}`}
            description={`${p.targetName} · ${formatVnd(p.amount)} · ${formatDateVi(p.paymentDate)}`}
            action={reconcilePaymentAction}
            hiddenFields={{ paymentId: p.id }}
            fields={[
              { name: "bankRef", label: "Mã giao dịch ngân hàng", placeholder: "VD: FT2612XXXX", fullWidth: true },
              { name: "reconciledDate", label: "Ngày đối chiếu", type: "date", defaultValue: todayIso, fullWidth: true },
            ]}
            triggerLabel="Đối chiếu"
            triggerClassName="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
            submitLabel="Xác nhận đối chiếu"
            showIcon={false}
          />
        )
      }
    />
  );
}

/* ================== RFQ GRID ================== */

export interface RfqGridRow {
  id: string;
  rfqNo: string;
  title: string;
  projectId: string;
  projectCode: string;
  projectName: string;
  deadline: string | null;
  status: string;
  notes: string | null;
  lines: Array<{ id: string; sku: string; name: string; qty: number; uom: string; note: string | null }>;
  quotes: Array<{
    id: string;
    supplierName: string;
    totalAmount: number;
    leadTimeDays: number;
    notes: string | null;
    isSelected: boolean;
  }>;
}

const RFQ_STATUS_LABELS: Record<string, string> = {
  OPEN: "Đang mời báo giá",
  CLOSED: "Đã chốt nhận giá",
  AWARDED: "Đã chọn NCC",
  CANCELLED: "Đã huỷ",
};

export function RfqGrid({
  rows,
  itemOptions,
  supplierOptions,
  isDirector,
}: {
  rows: RfqGridRow[];
  itemOptions: Array<{ value: string; label: string }>;
  supplierOptions: Array<{ value: string; label: string }>;
  isDirector: boolean;
}) {
  const projectOpts = Array.from(new Set(rows.map((r) => r.projectCode))).sort().map((v) => ({ value: v, label: v }));
  const columns: SmartGridColumn<RfqGridRow>[] = [
    {
      id: "rfqNo",
      header: "Mã RFQ",
      value: (r) => r.rfqNo,
      cell: (r) => <span className="font-mono text-xs font-bold text-emerald-700">{r.rfqNo}</span>,
    },
    {
      id: "title",
      header: "Tiêu đề",
      value: (r) => r.title,
      cell: (r) => <span className="text-xs font-semibold text-slate-900">{r.title}</span>,
    },
    {
      id: "projectCode",
      header: "Dự án",
      value: (r) => r.projectCode,
      groupable: true,
      cell: (r) => (
        <Link
          href={`/projects/${r.projectId}`}
          onClick={(e) => e.stopPropagation()}
          className="font-mono text-xs font-semibold text-emerald-700 hover:underline"
        >
          {r.projectCode}
        </Link>
      ),
    },
    {
      id: "status",
      header: "Trạng thái",
      value: (r) => r.status,
      groupable: true,
      cell: (r) => (
        <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700">
          {RFQ_STATUS_LABELS[r.status] ?? r.status}
        </span>
      ),
      exportValue: (r) => RFQ_STATUS_LABELS[r.status] ?? r.status,
    },
    {
      id: "lines",
      header: "Dòng hàng",
      value: (r) => r.lines.length,
      numeric: true,
      cell: (r) => <span className="text-xs tabular-nums">{r.lines.length}</span>,
    },
    {
      id: "quotes",
      header: "Báo giá NCC",
      value: (r) => r.quotes.length,
      numeric: true,
      cell: (r) => <span className="text-xs tabular-nums">{r.quotes.length} NCC</span>,
    },
    {
      id: "bestPrice",
      header: "Giá thấp nhất",
      value: (r) => r.quotes[0]?.totalAmount ?? 0,
      numeric: true,
      cell: (r) => (
        <span className="text-xs font-semibold tabular-nums text-emerald-700">
          {r.quotes[0] ? formatCompactVnd(r.quotes[0].totalAmount) : "—"}
        </span>
      ),
      exportValue: (r) => (r.quotes[0] ? Math.round(r.quotes[0].totalAmount) : 0),
    },
    {
      id: "deadline",
      header: "Hạn báo giá",
      value: (r) => r.deadline ?? "",
      cell: (r) => <span className="text-xs text-slate-600">{r.deadline ? formatDateVi(r.deadline) : "—"}</span>,
      exportValue: (r) => (r.deadline ? formatDateVi(r.deadline) : ""),
    },
  ];

  return (
    <SmartGrid
      rows={rows}
      columns={columns}
      getRowId={(r) => r.id}
      searchText={(r) => `${r.rfqNo} ${r.title} ${r.projectCode} ${r.projectName} ${r.lines.map((l) => `${l.sku} ${l.name}`).join(" ")} ${r.quotes.map((q) => q.supplierName).join(" ")}`}
      searchPlaceholder="Tìm không dấu: mã RFQ, tiêu đề, dự án, SKU, NCC..."
      filters={[
        { id: "status", label: "Tất cả trạng thái", options: Object.entries(RFQ_STATUS_LABELS).map(([value, label]) => ({ value, label })), value: (r) => r.status },
        { id: "project", label: "Tất cả dự án", options: projectOpts, value: (r) => r.projectCode },
      ]}
      groups={[
        { id: "status", label: "Trạng thái", format: (v) => RFQ_STATUS_LABELS[v] ?? v },
        { id: "projectCode", label: "Dự án" },
      ]}
      exportFileName="ERPIRR-RFQ"
      viewModule="RFQ"
      emptyText="Chưa có RFQ nào."
      footerSummary={(filtered) => (
        <span>
          {filtered.length} RFQ · Bấm dòng để xem bảng so sánh NCC, thêm vật tư hoặc chọn nhà cung cấp
        </span>
      )}
      renderDrawerTitle={(rfq) => (
        <div>
          <p className="font-mono text-[11px] font-bold text-emerald-700">{rfq.rfqNo}</p>
          <h2 className="text-base font-bold text-slate-900">{rfq.title}</h2>
          <p className="text-xs text-slate-500">
            <Link href={`/projects/${rfq.projectId}`} className="font-semibold text-emerald-700 hover:underline">
              {rfq.projectCode}
            </Link>{" "}
            — {rfq.projectName}
          </p>
        </div>
      )}
      renderDrawer={(rfq) => {
        const bestAmount = rfq.quotes.length > 0 ? rfq.quotes[0].totalAmount : null;
        return (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap gap-1.5">
              {rfq.status === "OPEN" && (
                <>
                  <EditModalButton
                    title={`Thêm dòng hàng — ${rfq.rfqNo}`}
                    action={addRfqLineAction}
                    hiddenFields={{ rfqId: rfq.id }}
                    fields={[
                      { name: "itemId", label: "Vật tư *", type: "select", options: itemOptions, required: true, fullWidth: true },
                      { name: "qty", label: "Số lượng *", type: "number", min: 1, step: "any", required: true },
                      { name: "note", label: "Yêu cầu kỹ thuật", fullWidth: true },
                    ]}
                    triggerLabel="+ Dòng hàng"
                    showIcon={false}
                  />
                  <ActionButton action={setRfqStatusAction} fields={{ id: rfq.id, status: "CLOSED" }} label="Chốt nhận giá" className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50" />
                </>
              )}
              {(rfq.status === "OPEN" || rfq.status === "CLOSED") && (
                <EditModalButton
                  title={`Nhập báo giá NCC — ${rfq.rfqNo}`}
                  action={addRfqQuoteAction}
                  hiddenFields={{ rfqId: rfq.id }}
                  fields={[
                    { name: "supplierId", label: "Nhà cung cấp *", type: "select", options: supplierOptions, required: true, fullWidth: true },
                    { name: "totalAmount", label: "Tổng giá trị (VNĐ) *", type: "number", min: 1, required: true },
                    { name: "leadTimeDays", label: "Thời gian giao (ngày)", type: "number", min: 0, defaultValue: 7 },
                    { name: "notes", label: "Điều khoản / ghi chú", type: "textarea", fullWidth: true },
                  ]}
                  triggerLabel="+ Báo giá NCC"
                  triggerClassName="rounded-md border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-700 hover:bg-sky-100"
                  showIcon={false}
                />
              )}
              {rfq.status === "CLOSED" && (
                <ActionButton action={setRfqStatusAction} fields={{ id: rfq.id, status: "OPEN" }} label="Mở lại" className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50" />
              )}
              {rfq.status === "OPEN" && (
                <ActionButton action={setRfqStatusAction} fields={{ id: rfq.id, status: "CANCELLED" }} label="Huỷ RFQ" confirmText={`Huỷ RFQ ${rfq.rfqNo}?`} className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-700 hover:bg-amber-100" />
              )}
              {isDirector && rfq.status !== "AWARDED" && (
                <ActionButton action={deleteRfqAction} fields={{ id: rfq.id }} label="Xoá" confirmText={`Xoá RFQ ${rfq.rfqNo}?`} className="rounded-md border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50" />
              )}
            </div>

            <div>
              <p className="mb-1.5 font-semibold text-slate-700">Danh sách vật tư ({rfq.lines.length})</p>
              <table className="w-full rounded-lg border border-slate-200">
                <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="px-2.5 py-1.5 text-left">SKU / Vật tư</th>
                    <th className="px-2.5 py-1.5 text-right">SL</th>
                    {rfq.status === "OPEN" && <th className="px-2.5 py-1.5" />}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rfq.lines.map((line) => (
                    <tr key={line.id}>
                      <td className="px-2.5 py-1.5">
                        <Link href={`/warehouse?tab=catalog&q=${encodeURIComponent(line.sku)}`} className="font-mono font-bold text-emerald-700 hover:underline">
                          {line.sku}
                        </Link>{" "}
                        {line.name}
                      </td>
                      <td className="px-2.5 py-1.5 text-right tabular-nums">
                        {formatNumber(line.qty)} {line.uom}
                      </td>
                      {rfq.status === "OPEN" && (
                        <td className="px-2.5 py-1.5 text-right">
                          <ActionButton action={deleteRfqLineAction} fields={{ id: line.id }} label="Xoá" className="text-[11px] font-semibold text-rose-600 hover:underline" />
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div>
              <p className="mb-1.5 font-semibold text-slate-700">So sánh báo giá NCC ({rfq.quotes.length})</p>
              {rfq.quotes.length === 0 ? (
                <p className="rounded-lg border border-dashed border-slate-200 p-3 text-center text-slate-500">Chưa có báo giá NCC nào.</p>
              ) : (
                <table className="w-full rounded-lg border border-slate-200">
                  <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                    <tr>
                      <th className="px-2.5 py-1.5 text-left">NCC</th>
                      <th className="px-2.5 py-1.5 text-right">Tổng tiền</th>
                      <th className="px-2.5 py-1.5 text-right">Giao</th>
                      <th className="px-2.5 py-1.5 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rfq.quotes.map((q) => (
                      <tr key={q.id} className={q.isSelected ? "bg-emerald-50/70" : ""}>
                        <td className="px-2.5 py-1.5">
                          <strong>{q.supplierName}</strong>
                          {bestAmount !== null && q.totalAmount === bestAmount && (
                            <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">RẺ NHẤT</span>
                          )}
                          {q.isSelected && (
                            <span className="ml-1.5 rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white">ĐÃ CHỌN</span>
                          )}
                        </td>
                        <td className="px-2.5 py-1.5 text-right font-semibold tabular-nums">{formatVnd(q.totalAmount)}</td>
                        <td className="px-2.5 py-1.5 text-right tabular-nums">{q.leadTimeDays} ngày</td>
                        <td className="px-2.5 py-1.5 text-right">
                          <div className="flex justify-end gap-1">
                            {isDirector && rfq.status !== "AWARDED" && rfq.status !== "CANCELLED" && (
                              <ActionButton action={awardRfqAction} fields={{ quoteId: q.id }} label="Chọn" confirmText={`Chọn ${q.supplierName} cho ${rfq.rfqNo}?`} className="rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-emerald-700" />
                            )}
                            {rfq.status !== "AWARDED" && (
                              <ActionButton action={deleteRfqQuoteAction} fields={{ id: q.id }} label="Xoá" className="text-[10px] font-semibold text-rose-600 hover:underline" />
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        );
      }}
    />
  );
}
