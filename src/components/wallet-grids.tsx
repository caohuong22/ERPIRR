"use client";

import Link from "next/link";
import {
  bulkAcceptTransfersAction,
  bulkDisburseAdvancesAction,
  bulkRejectTransfersAction,
  bulkReviewAdvancesAction,
  bulkReviewExpenseClaimsAction,
  rejectTransferAction,
  voidWalletTransactionAction,
} from "@/app/wallet-actions";
import { ActionButton } from "@/components/edit-modal";
import { SmartGrid, type SmartGridBulkAction, type SmartGridColumn } from "@/components/smart-grid";
import { StatusBadge } from "@/components/status-badge";
import { InlineActionButton } from "@/components/wallet-inline-actions";
import { formatCompactVnd, formatVnd } from "@/lib/format";

export const ADDITIONAL_STATUS_LABELS: Record<string, string> = {
  PENDING: "Chờ duyệt",
  APPROVED: "Đã duyệt",
  REJECTED: "Từ chối",
  DISBURSED: "Đã giải ngân",
  ACCEPTED: "Đã xác nhận",
};

export const TX_TYPE_LABELS: Record<string, string> = {
  ADVANCE: "Cấp tạm ứng (+)",
  EXPENSE: "Chi đã duyệt (-)",
  REFUND: "Hoàn ứng (-)",
  TRANSFER_IN: "Nhận chuyển quỹ (+)",
  TRANSFER_OUT: "Chuyển quỹ (-)",
  ADJUSTMENT: "Điều chỉnh",
};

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

function idsForm(ids: string[], extra?: Record<string, string>): FormData {
  const fd = new FormData();
  fd.set("idsJson", JSON.stringify(ids));
  if (extra) for (const [k, v] of Object.entries(extra)) fd.set(k, v);
  return fd;
}

const dangerBtnClass =
  "rounded border border-rose-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-50";

export interface AdvanceGridRow {
  id: string;
  requestNo: string;
  engineerName: string;
  projectCode: string;
  projectName: string;
  amount: number;
  purpose: string;
  status: string;
  rejectReason: string | null;
  approvedBy: string | null;
  disbursedBy: string | null;
  createdAt: string;
}

export function AdvancesGrid({
  rows,
  isDirector,
  isAccounting,
}: {
  rows: AdvanceGridRow[];
  isDirector: boolean;
  isAccounting: boolean;
}) {
  const statusOptions = Array.from(new Set(rows.map((r) => r.status))).map((s) => ({
    value: s,
    label: ADDITIONAL_STATUS_LABELS[s] ?? s,
  }));
  const projectOptions = Array.from(new Set(rows.map((r) => r.projectCode)))
    .sort()
    .map((code) => ({ value: code, label: code }));

  const columns: SmartGridColumn<AdvanceGridRow>[] = [
    {
      id: "requestNo",
      header: "Số phiếu",
      value: (r) => r.requestNo,
      cell: (r) => (
        <Link
          href={`/print/advance/${r.id}`}
          target="_blank"
          onClick={(e) => e.stopPropagation()}
          className="font-mono text-xs font-bold text-emerald-700 hover:underline"
        >
          {r.requestNo}
        </Link>
      ),
    },
    {
      id: "engineerName",
      header: "Kỹ sư đề xuất",
      value: (r) => r.engineerName,
      cell: (r) => <span className="text-xs font-medium text-slate-800">{r.engineerName}</span>,
    },
    {
      id: "projectCode",
      header: "Dự án",
      value: (r) => r.projectCode,
      groupable: true,
      cell: (r) => (
        <Link
          href={`/projects?q=${encodeURIComponent(r.projectCode)}`}
          onClick={(e) => e.stopPropagation()}
          className="font-mono text-xs font-semibold text-emerald-700 hover:underline"
        >
          {r.projectCode}
        </Link>
      ),
    },
    {
      id: "purpose",
      header: "Mục đích",
      value: (r) => r.purpose,
      cell: (r) => (
        <span className="block max-w-[240px] truncate text-xs text-slate-700" title={r.purpose}>
          {r.purpose}
        </span>
      ),
    },
    {
      id: "amount",
      header: "Số tiền",
      value: (r) => r.amount,
      numeric: true,
      cell: (r) => (
        <span className="text-xs font-bold tabular-nums text-slate-900">{formatCompactVnd(r.amount)}</span>
      ),
      exportValue: (r) => Math.round(r.amount),
    },
    {
      id: "status",
      header: "Trạng thái",
      value: (r) => r.status,
      groupable: true,
      cell: (r) => <StatusBadge value={r.status} />,
      exportValue: (r) => ADDITIONAL_STATUS_LABELS[r.status] ?? r.status,
    },
    {
      id: "createdAt",
      header: "Ngày tạo",
      value: (r) => r.createdAt,
      cell: (r) => <span className="text-xs text-slate-600">{formatDateVN(r.createdAt)}</span>,
      exportValue: (r) => formatDateVN(r.createdAt),
    },
  ];

  const bulkActions: SmartGridBulkAction<AdvanceGridRow>[] = [];
  if (isDirector) {
    bulkActions.push(
      {
        label: "Duyệt tạm ứng",
        action: (ids) => bulkReviewAdvancesAction(idsForm(ids, { decision: "APPROVE" })),
      },
      {
        label: "Từ chối",
        tone: "danger",
        action: (ids) => bulkReviewAdvancesAction(idsForm(ids, { decision: "REJECT" })),
      }
    );
  }
  if (isAccounting) {
    bulkActions.push({
      label: "Giải ngân & tăng ví",
      action: (ids) => bulkDisburseAdvancesAction(idsForm(ids)),
    });
  }

  return (
    <SmartGrid
      rows={rows}
      columns={columns}
      getRowId={(r) => r.id}
      searchText={(r) => `${r.requestNo} ${r.engineerName} ${r.projectCode} ${r.projectName} ${r.purpose} ${r.status}`}
      searchPlaceholder="Tìm không dấu: số phiếu, kỹ sư, dự án, mục đích..."
      filters={[
        { id: "status", label: "Tất cả trạng thái", options: statusOptions, value: (r) => r.status },
        { id: "project", label: "Tất cả dự án", options: projectOptions, value: (r) => r.projectCode },
      ]}
      groups={[
        { id: "status", label: "Trạng thái", format: (v) => ADDITIONAL_STATUS_LABELS[v] ?? v },
        { id: "projectCode", label: "Dự án" },
      ]}
      selectable={bulkActions.length > 0}
      bulkActions={bulkActions}
      exportFileName="ERPIRR-De-xuat-tam-ung"
      viewModule="WALLET_ADV"
      emptyText="Chưa có đề xuất tạm ứng."
      footerSummary={(filtered) => (
        <span>
          {filtered.length} đề xuất · Tổng giá trị:{" "}
          <strong className="text-slate-900">
            {formatCompactVnd(filtered.reduce((s, r) => s + r.amount, 0))}
          </strong>{" "}
          · Chờ duyệt: {filtered.filter((r) => r.status === "PENDING").length}
        </span>
      )}
      rowActions={(r) => {
        if (r.status === "PENDING" && isDirector) {
          return (
            <>
              <InlineActionButton action={bulkReviewAdvancesAction} fields={{ idsJson: JSON.stringify([r.id]), decision: "APPROVE" }} label="Duyệt" />
              <InlineActionButton
                action={bulkReviewAdvancesAction}
                fields={{ idsJson: JSON.stringify([r.id]), decision: "REJECT" }}
                label="Từ chối"
                className={dangerBtnClass}
              />
            </>
          );
        }
        if (r.status === "APPROVED" && isAccounting) {
          return (
            <InlineActionButton
              action={bulkDisburseAdvancesAction}
              fields={{ idsJson: JSON.stringify([r.id]) }}
              label="Giải ngân"
            />
          );
        }
        return null;
      }}
      renderDrawerTitle={(r) => (
        <div>
          <p className="font-mono text-[11px] font-bold text-emerald-700">{r.requestNo}</p>
          <h2 className="text-base font-bold text-slate-900">{r.engineerName}</h2>
          <p className="text-xs text-slate-500">
            {r.projectCode} — {r.projectName}
          </p>
          <a
            href={`/print/advance/${r.id}`}
            target="_blank"
            rel="noreferrer"
            className="mt-1 inline-flex rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
          >
            In phiếu tạm ứng
          </a>
        </div>
      )}
      renderDrawer={(r) => (
        <dl className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 text-xs">
          <div>
            <dt className="text-slate-500">Số tiền</dt>
            <dd className="text-sm font-bold text-slate-900">{formatVnd(r.amount)}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Trạng thái</dt>
            <dd className="mt-0.5"><StatusBadge value={r.status} /></dd>
          </div>
          <div className="col-span-2">
            <dt className="text-slate-500">Mục đích</dt>
            <dd className="font-medium text-slate-800">{r.purpose}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Ngày tạo</dt>
            <dd className="font-medium text-slate-800">{formatDateVN(r.createdAt)}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Người duyệt</dt>
            <dd className="font-medium text-slate-800">{r.approvedBy ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Người giải ngân</dt>
            <dd className="font-medium text-slate-800">{r.disbursedBy ?? "—"}</dd>
          </div>
          {r.rejectReason && (
            <div className="col-span-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">
              Lý do từ chối: {r.rejectReason}
            </div>
          )}
        </dl>
      )}
    />
  );
}

export interface ClaimGridRow {
  id: string;
  claimNo: string;
  engineerName: string;
  projectCode: string;
  projectName: string;
  categoryName: string;
  amount: number;
  description: string;
  expenseDate: string;
  status: string;
  receiptPath: string | null;
  rejectReason: string | null;
  approvedBy: string | null;
}

export function ClaimsGrid({ rows, canReview }: { rows: ClaimGridRow[]; canReview: boolean }) {
  const statusOptions = Array.from(new Set(rows.map((r) => r.status))).map((s) => ({
    value: s,
    label: ADDITIONAL_STATUS_LABELS[s] ?? s,
  }));
  const categoryOptions = Array.from(new Set(rows.map((r) => r.categoryName)))
    .sort()
    .map((name) => ({ value: name, label: name }));

  const columns: SmartGridColumn<ClaimGridRow>[] = [
    {
      id: "claimNo",
      header: "Số phiếu",
      value: (r) => r.claimNo,
      cell: (r) => (
        <Link
          href={`/print/claim/${r.id}`}
          target="_blank"
          onClick={(e) => e.stopPropagation()}
          className="font-mono text-xs font-bold text-emerald-700 hover:underline"
        >
          {r.claimNo}
        </Link>
      ),
    },
    {
      id: "engineerName",
      header: "Kỹ sư",
      value: (r) => r.engineerName,
      cell: (r) => <span className="text-xs font-medium text-slate-800">{r.engineerName}</span>,
    },
    {
      id: "projectCode",
      header: "Dự án",
      value: (r) => r.projectCode,
      groupable: true,
      cell: (r) => (
        <Link
          href={`/projects?q=${encodeURIComponent(r.projectCode)}`}
          onClick={(e) => e.stopPropagation()}
          className="font-mono text-xs font-semibold text-emerald-700 hover:underline"
        >
          {r.projectCode}
        </Link>
      ),
    },
    {
      id: "categoryName",
      header: "Mục chi",
      value: (r) => r.categoryName,
      cell: (r) => <span className="text-xs text-slate-700">{r.categoryName}</span>,
    },
    {
      id: "description",
      header: "Nội dung",
      value: (r) => r.description,
      cell: (r) => (
        <span className="block max-w-[240px] truncate text-xs text-slate-700" title={r.description}>
          {r.description}
        </span>
      ),
    },
    {
      id: "amount",
      header: "Số tiền",
      value: (r) => r.amount,
      numeric: true,
      cell: (r) => (
        <span className="text-xs font-bold tabular-nums text-slate-900">{formatCompactVnd(r.amount)}</span>
      ),
      exportValue: (r) => Math.round(r.amount),
    },
    {
      id: "expenseDate",
      header: "Ngày chi",
      value: (r) => r.expenseDate,
      cell: (r) => <span className="text-xs text-slate-600">{formatDateVN(r.expenseDate)}</span>,
      exportHeader: "Ngày chi",
      exportValue: (r) => formatDateVN(r.expenseDate),
    },
    {
      id: "status",
      header: "Trạng thái",
      value: (r) => r.status,
      groupable: true,
      cell: (r) => <StatusBadge value={r.status} />,
      exportValue: (r) => ADDITIONAL_STATUS_LABELS[r.status] ?? r.status,
    },
    {
      id: "receipt",
      header: "Chứng từ",
      value: (r) => (r.receiptPath ? "Có" : "Không"),
      cell: (r) =>
        r.receiptPath ? (
          <a
            href={`/api/files/${r.receiptPath}`}
            target="_blank"
            rel="noreferrer"
            onClick={(event) => event.stopPropagation()}
            className="text-[11px] font-semibold text-emerald-700 hover:underline"
          >
            Xem ảnh/PDF
          </a>
        ) : (
          <span className="text-[11px] text-slate-400">Không</span>
        ),
    },
  ];

  const bulkActions: SmartGridBulkAction<ClaimGridRow>[] = canReview
    ? [
        {
          label: "Duyệt chi (trừ ví + vào CP)",
          action: (ids) => bulkReviewExpenseClaimsAction(idsForm(ids, { decision: "APPROVE" })),
        },
        {
          label: "Từ chối",
          tone: "danger",
          action: (ids) => bulkReviewExpenseClaimsAction(idsForm(ids, { decision: "REJECT" })),
        },
      ]
    : [];

  return (
    <SmartGrid
      rows={rows}
      columns={columns}
      getRowId={(r) => r.id}
      searchText={(r) =>
        `${r.claimNo} ${r.engineerName} ${r.projectCode} ${r.categoryName} ${r.description} ${r.status}`
      }
      searchPlaceholder="Tìm không dấu: số phiếu, kỹ sư, dự án, mục chi, nội dung..."
      filters={[
        { id: "status", label: "Tất cả trạng thái", options: statusOptions, value: (r) => r.status },
        { id: "category", label: "Tất cả mục chi", options: categoryOptions, value: (r) => r.categoryName },
      ]}
      groups={[
        { id: "status", label: "Trạng thái", format: (v) => ADDITIONAL_STATUS_LABELS[v] ?? v },
        { id: "projectCode", label: "Dự án" },
      ]}
      selectable={bulkActions.length > 0}
      bulkActions={bulkActions}
      exportFileName="ERPIRR-Phieu-khai-bao-chi"
      viewModule="WALLET_CLAIMS"
      emptyText="Chưa có phiếu khai báo chi."
      footerSummary={(filtered) => (
        <span>
          {filtered.length} phiếu · Tổng tiền:{" "}
          <strong className="text-slate-900">
            {formatCompactVnd(filtered.reduce((s, r) => s + r.amount, 0))}
          </strong>{" "}
          · Chờ duyệt: {filtered.filter((r) => r.status === "PENDING").length}
        </span>
      )}
      rowActions={(r) => {
        if (r.status !== "PENDING" || !canReview) return null;
        return (
          <>
            <InlineActionButton
              action={bulkReviewExpenseClaimsAction}
              fields={{ idsJson: JSON.stringify([r.id]), decision: "APPROVE" }}
              label="Duyệt chi"
            />
            <InlineActionButton
              action={bulkReviewExpenseClaimsAction}
              fields={{ idsJson: JSON.stringify([r.id]), decision: "REJECT" }}
              label="Từ chối"
              className={dangerBtnClass}
            />
          </>
        );
      }}
      renderDrawerTitle={(r) => (
        <div>
          <p className="font-mono text-[11px] font-bold text-emerald-700">{r.claimNo}</p>
          <h2 className="text-base font-bold text-slate-900">
            {r.categoryName} — {formatVnd(r.amount)}
          </h2>
          <p className="text-xs text-slate-500">
            {r.engineerName} · {r.projectCode} — {r.projectName}
          </p>
          <a
            href={`/print/claim/${r.id}`}
            target="_blank"
            rel="noreferrer"
            className="mt-1 inline-flex rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
          >
            In phiếu chi phí
          </a>
        </div>
      )}
      renderDrawer={(r) => (
        <div className="space-y-4 text-xs">
          <dl className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
            <div>
              <dt className="text-slate-500">Kỹ sư khai báo</dt>
              <dd className="font-medium text-slate-800">{r.engineerName}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Trạng thái</dt>
              <dd className="mt-0.5"><StatusBadge value={r.status} /></dd>
            </div>
            <div>
              <dt className="text-slate-500">Ngày chi</dt>
              <dd className="font-medium text-slate-800">{formatDateVN(r.expenseDate)}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Người duyệt</dt>
              <dd className="font-medium text-slate-800">{r.approvedBy ?? "—"}</dd>
            </div>
            <div className="col-span-2">
              <dt className="text-slate-500">Nội dung chi</dt>
              <dd className="font-medium text-slate-800">{r.description}</dd>
            </div>
            {r.rejectReason && (
              <div className="col-span-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">
                Lý do từ chối: {r.rejectReason}
              </div>
            )}
          </dl>
          {r.receiptPath ? (
            <a
              href={`/api/files/${r.receiptPath}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              Mở chứng từ / hóa đơn (ảnh hoặc PDF)
            </a>
          ) : (
            <p className="rounded-xl border border-dashed border-slate-200 p-3 text-slate-500">
              Phiếu chi không đính kèm chứng từ.
            </p>
          )}
        </div>
      )}
    />
  );
}

export interface TransferGridRow {
  id: string;
  transferNo: string;
  fromName: string;
  toUserId: string;
  toName: string;
  amount: number;
  note: string | null;
  status: string;
  createdBy: string;
  acceptedBy: string | null;
  createdAt: string;
}

export function TransfersGrid({
  rows,
  currentUserId,
  isDirector,
  isAccounting,
}: {
  rows: TransferGridRow[];
  currentUserId: string;
  isDirector: boolean;
  isAccounting: boolean;
}) {
  const statusOptions = Array.from(new Set(rows.map((r) => r.status))).map((s) => ({
    value: s,
    label: ADDITIONAL_STATUS_LABELS[s] ?? s,
  }));
  const columns: SmartGridColumn<TransferGridRow>[] = [
    {
      id: "transferNo",
      header: "Số lệnh",
      value: (r) => r.transferNo,
      cell: (r) => <span className="font-mono text-xs font-bold text-slate-900">{r.transferNo}</span>,
    },
    {
      id: "route",
      header: "Người chuyển → Người nhận",
      value: (r) => `${r.fromName} ${r.toName}`,
      cell: (r) => (
        <span className="text-xs font-medium text-slate-800">
          {r.fromName} <span className="text-slate-400">→</span> {r.toName}
        </span>
      ),
      exportValue: (r) => `${r.fromName} → ${r.toName}`,
      exportHeader: "Luồng chuyển quỹ",
    },
    {
      id: "amount",
      header: "Số tiền",
      value: (r) => r.amount,
      numeric: true,
      cell: (r) => (
        <span className="text-xs font-bold tabular-nums text-slate-900">{formatCompactVnd(r.amount)}</span>
      ),
      exportValue: (r) => Math.round(r.amount),
    },
    {
      id: "note",
      header: "Ghi chú",
      value: (r) => r.note ?? "",
      cell: (r) => (
        <span className="block max-w-[220px] truncate text-xs text-slate-600">{r.note || "Bàn giao quỹ hiện trường"}</span>
      ),
    },
    {
      id: "status",
      header: "Trạng thái",
      value: (r) => r.status,
      groupable: true,
      cell: (r) => <StatusBadge value={r.status} />,
      exportValue: (r) => ADDITIONAL_STATUS_LABELS[r.status] ?? r.status,
    },
    {
      id: "createdAt",
      header: "Ngày tạo",
      value: (r) => r.createdAt,
      cell: (r) => <span className="text-xs text-slate-600">{formatDateVN(r.createdAt)}</span>,
      exportValue: (r) => formatDateVN(r.createdAt),
    },
  ];

  const canAct = (r: TransferGridRow) =>
    r.toUserId === currentUserId || isDirector || isAccounting;

  const bulkActions: SmartGridBulkAction<TransferGridRow>[] = [
    {
      label: "Xác nhận đã nhận tiền",
      action: (ids) => bulkAcceptTransfersAction(idsForm(ids)),
    },
    {
      label: "Từ chối",
      tone: "danger",
      action: (ids) => bulkRejectTransfersAction(idsForm(ids)),
    },
  ];

  return (
    <SmartGrid
      rows={rows}
      columns={columns}
      getRowId={(r) => r.id}
      searchText={(r) => `${r.transferNo} ${r.fromName} ${r.toName} ${r.note ?? ""} ${r.status}`}
      searchPlaceholder="Tìm không dấu: số lệnh, người chuyển/nhận, ghi chú..."
      filters={[{ id: "status", label: "Tất cả trạng thái", options: statusOptions, value: (r) => r.status }]}
      groups={[{ id: "status", label: "Trạng thái", format: (v) => ADDITIONAL_STATUS_LABELS[v] ?? v }]}
      selectable
      bulkActions={bulkActions}
      exportFileName="ERPIRR-Lenh-chuyen-quy"
      viewModule="WALLET_TRANSFERS"
      emptyText="Chưa có lệnh chuyển quỹ."
      footerSummary={(filtered) => (
        <span>
          {filtered.length} lệnh · Tổng tiền:{" "}
          <strong className="text-slate-900">
            {formatCompactVnd(filtered.reduce((s, r) => s + r.amount, 0))}
          </strong>{" "}
          · Chờ xác nhận: {filtered.filter((r) => r.status === "PENDING").length}
        </span>
      )}
      rowActions={(r) => {
        if (r.status !== "PENDING" || !canAct(r)) return null;
        return (
          <>
            <InlineActionButton
              action={bulkAcceptTransfersAction}
              fields={{ idsJson: JSON.stringify([r.id]) }}
              label="Xác nhận nhận tiền"
            />
            <InlineActionButton
              action={rejectTransferAction}
              fields={{ transferId: r.id }}
              label="Từ chối"
              className={dangerBtnClass}
            />
          </>
        );
      }}
      renderDrawerTitle={(r) => (
        <div>
          <p className="font-mono text-[11px] font-bold text-emerald-700">{r.transferNo}</p>
          <h2 className="text-base font-bold text-slate-900">
            {r.fromName} → {r.toName}
          </h2>
          <p className="text-xs text-slate-500">{formatVnd(r.amount)}</p>
        </div>
      )}
      renderDrawer={(r) => (
        <dl className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 text-xs">
          <div>
            <dt className="text-slate-500">Người chuyển</dt>
            <dd className="font-medium text-slate-800">{r.fromName}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Người nhận</dt>
            <dd className="font-medium text-slate-800">{r.toName}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Số tiền</dt>
            <dd className="font-bold text-slate-900">{formatVnd(r.amount)}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Trạng thái</dt>
            <dd className="mt-0.5"><StatusBadge value={r.status} /></dd>
          </div>
          <div>
            <dt className="text-slate-500">Người tạo</dt>
            <dd className="font-medium text-slate-800">{r.createdBy}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Người xác nhận</dt>
            <dd className="font-medium text-slate-800">{r.acceptedBy ?? "—"}</dd>
          </div>
          <div className="col-span-2">
            <dt className="text-slate-500">Ghi chú</dt>
            <dd className="font-medium text-slate-800">{r.note || "Bàn giao quỹ hiện trường"}</dd>
          </div>
        </dl>
      )}
    />
  );
}

export interface WalletTxGridRow {
  id: string;
  txnNo: string;
  engineerName: string;
  type: string;
  amount: number;
  balanceAfter: number;
  projectCode: string | null;
  note: string | null;
  createdBy: string;
  createdAt: string;
  voidedAt?: string | null;
  voidedBy?: string | null;
}

export function WalletTransactionsGrid({
  rows,
  canVoid = false,
}: {
  rows: WalletTxGridRow[];
  canVoid?: boolean;
}) {
  const typeOptions = Array.from(new Set(rows.map((r) => r.type))).map((type) => ({
    value: type,
    label: TX_TYPE_LABELS[type] ?? type,
  }));
  const engineerOptions = Array.from(new Set(rows.map((r) => r.engineerName)))
    .sort((a, b) => a.localeCompare(b, "vi"))
    .map((name) => ({ value: name, label: name }));

  const columns: SmartGridColumn<WalletTxGridRow>[] = [
    {
      id: "txnNo",
      header: "Số giao dịch",
      value: (r) => r.txnNo,
      cell: (r) => <span className="font-mono text-xs font-bold text-slate-900">{r.txnNo}</span>,
    },
    {
      id: "engineerName",
      header: "Kỹ sư",
      value: (r) => r.engineerName,
      groupable: true,
      cell: (r) => <span className="text-xs font-medium text-slate-800">{r.engineerName}</span>,
    },
    {
      id: "type",
      header: "Loại giao dịch",
      value: (r) => r.type,
      groupable: true,
      cell: (r) => (
        <span className="text-xs font-medium text-slate-700">{TX_TYPE_LABELS[r.type] ?? r.type}</span>
      ),
      exportHeader: "Loại giao dịch",
      exportValue: (r) => TX_TYPE_LABELS[r.type] ?? r.type,
    },
    {
      id: "amount",
      header: "Số tiền",
      value: (r) => r.amount,
      numeric: true,
      cell: (r) => (
        <span
          className={`text-xs font-bold tabular-nums ${
            r.voidedAt ? "text-slate-400 line-through" : r.amount >= 0 ? "text-emerald-700" : "text-rose-600"
          }`}
        >
          {r.amount >= 0 ? "+" : "−"}
          {formatCompactVnd(Math.abs(r.amount))}
          {r.voidedAt && <span className="ml-1 text-[10px] font-medium no-underline"> (đã huỷ)</span>}
        </span>
      ),
      exportValue: (r) => Math.round(r.amount),
    },
    {
      id: "balanceAfter",
      header: "Số dư sau GD",
      value: (r) => r.balanceAfter,
      numeric: true,
      cell: (r) => (
        <span className={`text-xs tabular-nums ${r.balanceAfter < 0 ? "text-rose-600" : "text-slate-700"}`}>
          {formatCompactVnd(r.balanceAfter)}
        </span>
      ),
      exportValue: (r) => Math.round(r.balanceAfter),
    },
    {
      id: "projectCode",
      header: "Dự án",
      value: (r) => r.projectCode ?? "",
      cell: (r) => <span className="font-mono text-[11px] text-slate-600">{r.projectCode ?? "—"}</span>,
    },
    {
      id: "note",
      header: "Diễn giải",
      value: (r) => r.note ?? "",
      cell: (r) => (
        <span className="block max-w-[240px] truncate text-xs text-slate-600" title={r.note ?? ""}>
          {r.note || "—"}
        </span>
      ),
    },
    {
      id: "createdAt",
      header: "Ngày GD",
      value: (r) => r.createdAt,
      cell: (r) => <span className="text-xs text-slate-600">{formatDateVN(r.createdAt)}</span>,
      exportHeader: "Ngày giao dịch",
      exportValue: (r) => formatDateVN(r.createdAt),
    },
  ];

  return (
    <SmartGrid
      rows={rows}
      columns={columns}
      getRowId={(r) => r.id}
      searchText={(r) =>
        `${r.txnNo} ${r.engineerName} ${TX_TYPE_LABELS[r.type] ?? r.type} ${r.projectCode ?? ""} ${r.note ?? ""} ${r.createdBy}`
      }
      searchPlaceholder="Tìm không dấu: số giao dịch, kỹ sư, dự án, diễn giải..."
      filters={[
        { id: "type", label: "Tất cả loại giao dịch", options: typeOptions, value: (r) => r.type },
        { id: "engineer", label: "Tất cả kỹ sư", options: engineerOptions, value: (r) => r.engineerName },
      ]}
      groups={[
        { id: "type", label: "Loại giao dịch", format: (v) => TX_TYPE_LABELS[v] ?? v },
        { id: "engineerName", label: "Kỹ sư" },
      ]}
      initialSorting={[{ id: "createdAt", desc: true }]}
      exportFileName="ERPIRR-Sao-ke-vi"
      viewModule="WALLET_TXNS"
      emptyText="Chưa có giao dịch ví phù hợp."
      rowActions={(r) => {
        if (!canVoid || r.voidedAt || r.type === "ADJUSTMENT") return null;
        return (
          <ActionButton
            action={voidWalletTransactionAction}
            fields={{ id: r.id }}
            label="Huỷ GD"
            confirmText={`Huỷ giao dịch ${r.txnNo} (${r.amount >= 0 ? "+" : "−"}${formatVnd(Math.abs(r.amount))})? Hệ thống sẽ tạo bút toán hoàn tác và cập nhật lại số dư ví ${r.engineerName}.`}
            className="rounded-md border border-rose-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-rose-600 hover:bg-rose-50"
          />
        );
      }}
      footerSummary={(filtered) => {
        const net = filtered.reduce((s, r) => s + r.amount, 0);
        return (
          <>
            <span>{filtered.length} giao dịch</span>
            <span>
              Dòng tiền ròng:{" "}
              <strong className={net >= 0 ? "text-emerald-700" : "text-rose-600"}>
                {net >= 0 ? "+" : "−"}
                {formatCompactVnd(Math.abs(net))}
              </strong>
            </span>
            <span className="text-[11px] text-slate-400">Bấm dòng để xem chi tiết giao dịch</span>
          </>
        );
      }}
      renderDrawerTitle={(r) => (
        <div>
          <p className="font-mono text-[11px] font-bold text-emerald-700">{r.txnNo}</p>
          <h2 className="text-base font-bold text-slate-900">
            {TX_TYPE_LABELS[r.type] ?? r.type}
          </h2>
          <p className="text-xs text-slate-500">
            {r.engineerName}
            {r.projectCode ? ` · ${r.projectCode}` : ""}
          </p>
        </div>
      )}
      renderDrawer={(r) => (
        <dl className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 text-xs">
          <div>
            <dt className="text-slate-500">Số tiền</dt>
            <dd className={`text-sm font-bold ${r.amount >= 0 ? "text-emerald-700" : "text-rose-600"}`}>
              {r.amount >= 0 ? "+" : "−"}
              {formatVnd(Math.abs(r.amount))}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Số dư sau giao dịch</dt>
            <dd className="font-medium text-slate-800">{formatVnd(r.balanceAfter)}</dd>
          </div>
          <div className="col-span-2">
            <dt className="text-slate-500">Diễn giải</dt>
            <dd className="font-medium text-slate-800">{r.note || "—"}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Ngày giao dịch</dt>
            <dd className="font-medium text-slate-800">{formatDateVN(r.createdAt)}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Người ghi sổ</dt>
            <dd className="font-medium text-slate-800">{r.createdBy}</dd>
          </div>
          {r.voidedAt && (
            <div className="col-span-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">
              Giao dịch đã huỷ bởi <strong>{r.voidedBy}</strong> lúc {formatDateVN(r.voidedAt)} — đã tạo bút toán hoàn tác tương ứng.
            </div>
          )}
        </dl>
      )}
    />
  );
}

export interface WalletBalanceGridRow {
  id: string;
  engineerName: string;
  email: string;
  roleKey: string;
  roleLabel: string;
  balance: number;
  advanceLimit: number;
  utilizationPct: number;
}

export function WalletBalancesGrid({ rows }: { rows: WalletBalanceGridRow[] }) {
  const roleOptions = Array.from(new Set(rows.map((r) => r.roleKey))).map((key) => ({
    value: key,
    label: rows.find((r) => r.roleKey === key)?.roleLabel ?? key,
  }));

  const columns: SmartGridColumn<WalletBalanceGridRow>[] = [
    {
      id: "engineerName",
      header: "Kỹ sư",
      value: (r) => r.engineerName,
      cell: (r) => (
        <div>
          <p className="text-xs font-semibold text-slate-900">{r.engineerName}</p>
          <p className="text-[11px] text-slate-500">{r.email}</p>
        </div>
      ),
    },
    {
      id: "roleLabel",
      header: "Vai trò",
      value: (r) => r.roleLabel,
      groupable: true,
      cell: (r) => <span className="text-xs text-slate-700">{r.roleLabel}</span>,
    },
    {
      id: "balance",
      header: "Số dư ví",
      value: (r) => r.balance,
      numeric: true,
      cell: (r) => (
        <span
          className={`text-xs font-bold tabular-nums ${
            r.balance < 0 ? "text-rose-600" : r.balance > 0 ? "text-emerald-700" : "text-slate-500"
          }`}
        >
          {formatCompactVnd(r.balance)}
        </span>
      ),
      exportValue: (r) => Math.round(r.balance),
    },
    {
      id: "advanceLimit",
      header: "Hạn mức tạm ứng",
      value: (r) => r.advanceLimit,
      numeric: true,
      cell: (r) => (
        <span className="text-xs tabular-nums text-slate-700">{formatCompactVnd(r.advanceLimit)}</span>
      ),
      exportValue: (r) => Math.round(r.advanceLimit),
    },
    {
      id: "utilizationPct",
      header: "% Hạn mức đang giữ",
      value: (r) => r.utilizationPct,
      numeric: true,
      cell: (r) => (
        <span className={`text-xs tabular-nums font-medium ${r.balance > 0 ? "text-amber-700" : "text-slate-600"}`}>
          {r.utilizationPct}%
        </span>
      ),
      exportValue: (r) => r.utilizationPct,
    },
  ];

  return (
    <SmartGrid
      rows={rows}
      columns={columns}
      getRowId={(r) => r.id}
      searchText={(r) => `${r.engineerName} ${r.email} ${r.roleLabel}`}
      searchPlaceholder="Tìm không dấu: kỹ sư, email, vai trò..."
      filters={[{ id: "role", label: "Tất cả vai trò", options: roleOptions, value: (r) => r.roleKey }]}
      groups={[{ id: "roleLabel", label: "Vai trò" }]}
      exportFileName="ERPIRR-Cong-no-vi-ky-su"
      viewModule="WALLET_BALANCES"
      emptyText="Chưa có ví kỹ sư nào."
      footerSummary={(filtered) => {
        const total = filtered.reduce((s, r) => s + r.balance, 0);
        return (
          <>
            <span>{filtered.length} ví kỹ sư</span>
            <span>
              Tổng số dư:{" "}
              <strong className={total < 0 ? "text-rose-600" : "text-emerald-700"}>
                {formatCompactVnd(total)}
              </strong>
            </span>
            <span className="text-[11px] text-slate-400">Số dư âm = kỹ sư đang chi tiền túi</span>
          </>
        );
      }}
      renderDrawerTitle={(r) => (
        <div>
          <h2 className="text-base font-bold text-slate-900">{r.engineerName}</h2>
          <p className="text-xs text-slate-500">{r.roleLabel} · {r.email}</p>
        </div>
      )}
      renderDrawer={(r) => (
        <dl className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 text-xs">
          <div>
            <dt className="text-slate-500">Số dư ví hiện tại</dt>
            <dd className={`text-sm font-bold ${r.balance < 0 ? "text-rose-600" : "text-emerald-700"}`}>
              {formatVnd(r.balance)}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Hạn mức tạm ứng</dt>
            <dd className="font-medium text-slate-800">{formatVnd(r.advanceLimit)}</dd>
          </div>
          <div className="col-span-2">
            <dt className="text-slate-500">Diễn giải</dt>
            <dd className="font-medium text-slate-800">
              {r.balance < 0
                ? "Kỹ sư đang chi tiền túi — công ty cần hoàn lại."
                : r.balance > 0
                  ? "Kỹ sư đang cầm tiền tạm ứng của công ty."
                  : "Ví đã tất toán về 0."}
            </dd>
          </div>
        </dl>
      )}
    />
  );
}
