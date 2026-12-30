"use client";

import { type FormEvent, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import {
  ExternalLink,
  FileText,
  MapPin,
  Pencil,
  Send,
  UserPlus,
  Wallet,
  X,
} from "lucide-react";
import {
  addProjectCommentAction,
  assignProjectMemberAction,
  deleteProjectCommentAction,
  loadProjectDrawerAction,
  removeProjectMemberAction,
} from "@/app/collaboration-actions";
import {
  ProjectEditForm,
  type ProjectEditCustomerOption,
  type ProjectEditProvinceOption,
} from "@/components/project-edit-form";
import { StatusBadge } from "@/components/status-badge";
import { formatCompactVnd, formatNumber, formatVnd } from "@/lib/format";
import { PROJECT_ROLE_LABELS, PROJECT_ROLE_OPTIONS } from "@/lib/project-roles";
import type {
  ProjectDrawerData,
  ProjectOverviewRow,
  UserOption,
} from "@/lib/queries/erp-queries";

const COST_CATEGORY_LABELS: Record<string, string> = {
  MATERIAL: "Vật tư",
  INTERNAL_LABOR: "Nhân công nội bộ",
  CASUAL_LABOR: "Nhân công thời vụ",
  SUBCONTRACT: "Thầu phụ",
  EQUIPMENT_RENTAL: "Thuê máy móc",
  SITE_OVERHEAD: "Chi phí chung công trường",
};

const VO_REASON_LABELS: Record<string, string> = {
  CLIENT_CHANGE: "Chủ đầu tư thay đổi",
  SITE_CONDITION: "Điều kiện hiện trường",
  TECH_ADJUSTMENT: "Điều chỉnh kỹ thuật",
};

const BRIEF_ACTION_LABELS: Record<string, string> = {
  PROJECT_CREATED: "Tạo dự án",
  PROJECT_MEMBER_ASSIGNED: "Phân công",
  PROJECT_MEMBER_UPDATED: "Cập nhật phân công",
  PROJECT_MEMBER_REMOVED: "Gỡ phân công",
  COMMENT_ADDED: "Bình luận",
  COMMENT_DELETED: "Xóa bình luận",
  CONTRACT_CREATED: "Tạo hợp đồng",
  MILESTONE_PAYMENT_COLLECTED: "Thu tiền mốc",
  VARIATION_ORDER_CREATED: "Tạo VO",
  BOQ_IMPORTED: "Import BOQ",
  DAILY_SITE_REPORT_CREATED: "Tạo DSR",
  QAQC_FORM_CREATED: "Tạo QA/QC",
  ADVANCE_REQUESTED: "Đề xuất tạm ứng",
  ADVANCE_APPROVED: "Duyệt tạm ứng",
  ADVANCE_REJECTED: "Từ chối tạm ứng",
  ADVANCE_DISBURSED: "Giải ngân tạm ứng",
  EXPENSE_CLAIM_SUBMITTED: "Khai báo chi",
  EXPENSE_CLAIM_APPROVED: "Duyệt phiếu chi",
  EXPENSE_CLAIM_REJECTED: "Từ chối phiếu chi",
  WALLET_REFUND_RECORDED: "Ghi nhận hoàn ứng",
  STOCK_ISSUE_PROJECT: "Xuất kho công trình",
  STOCK_RETURN_PROJECT: "Thu hồi vật tư",
  STOCK_GRN_PO: "Nhập kho",
  STOCK_TRANSFER: "Điều chuyển kho",
};

type DrawerTab = "overview" | "boq" | "wallet" | "site" | "comments" | "members" | "audit";

const TABS: { id: DrawerTab; label: string }[] = [
  { id: "overview", label: "Tổng quan" },
  { id: "boq", label: "BOQ & vật tư" },
  { id: "wallet", label: "Thu chi & tạm ứng" },
  { id: "site", label: "Nhật ký & VO" },
  { id: "comments", label: "Bình luận" },
  { id: "members", label: "Phân công" },
  { id: "audit", label: "Lịch sử" },
];

function formatDateVN(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(d);
}

function formatDateTimeVN(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(d);
}

function DataPlaceholder({ loading, error }: { loading: boolean; error: string | null }) {
  if (error) {
    return (
      <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
        {error}
      </p>
    );
  }
  if (loading) {
    return (
      <p className="rounded-xl border border-dashed border-slate-200 px-3 py-6 text-center text-xs text-slate-500">
        Đang tải dữ liệu liên kết...
      </p>
    );
  }
  return null;
}

function OverviewTab({ project }: { project: ProjectOverviewRow }) {
  const fullAddress = [project.addressDetail, project.communeName, project.provinceName]
    .filter(Boolean)
    .join(", ");
  const hasGps = project.lat != null && project.lng != null;
  const budgetWarnings = project.finance.budgetVariances.filter(
    (b) => b.alertStatus !== "OK"
  );

  const financeCards = [
    {
      label: "Giá trị HĐ (rollup)",
      value: formatVnd(project.finance.contractRevenue),
      tone: "text-slate-900",
    },
    {
      label: "Chi phí thực",
      value: formatVnd(project.finance.totalActualCost),
      tone: "text-slate-900",
    },
    {
      label: "Lãi gộp",
      value: formatVnd(project.finance.grossProfit),
      tone: project.finance.grossProfit >= 0 ? "text-emerald-700" : "text-rose-600",
    },
    {
      label: "Biên lãi gộp",
      value: `${project.finance.grossMarginPct}%`,
      tone: project.finance.grossMarginPct >= 0 ? "text-emerald-700" : "text-rose-600",
    },
    {
      label: "Dòng tiền ròng",
      value: formatVnd(project.finance.netCashflow),
      tone: project.finance.netCashflow >= 0 ? "text-emerald-700" : "text-rose-600",
    },
    {
      label: "Tiến độ TB",
      value: `${project.avgProgressPct}%`,
      tone: "text-slate-900",
    },
  ];

  return (
    <div className="space-y-5">
      <section>
        <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
          Thông tin chung
        </h3>
        <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-2.5 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-[11px] text-slate-500">Tỉnh / Thành phố</dt>
            <dd className="font-medium text-slate-800">
              {project.provinceName ?? "Chưa gắn địa giới"}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] text-slate-500">Xã / Phường</dt>
            <dd className="font-medium text-slate-800">{project.communeName ?? "—"}</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-[11px] text-slate-500">Địa chỉ</dt>
            <dd className="font-medium text-slate-800">{fullAddress || "—"}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-slate-500">Diện tích</dt>
            <dd className="font-medium text-slate-800">
              {formatNumber(project.totalAreaM2)} m²
            </dd>
          </div>
          <div>
            <dt className="text-[11px] text-slate-500">Phụ trách thi công</dt>
            <dd className="font-medium text-slate-800">{project.pmName ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-slate-500">Kỹ sư thiết kế</dt>
            <dd className="font-medium text-slate-800">
              {project.designEngineerName ?? "—"}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] text-slate-500">Ngày tạo</dt>
            <dd className="font-medium text-slate-800">{formatDateVN(project.createdAt)}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-slate-500">Bắt đầu</dt>
            <dd className="font-medium text-slate-800">{formatDateVN(project.startDate)}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-slate-500">Mục tiêu hoàn thành</dt>
            <dd className="font-medium text-slate-800">
              {formatDateVN(project.targetEndDate)}
            </dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-[11px] text-slate-500">Ghim GPS công trình</dt>
            <dd className="mt-0.5 flex flex-wrap items-center gap-2 font-medium text-slate-800">
              {hasGps ? (
                <>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-emerald-600" />
                    {project.lat!.toFixed(6)}, {project.lng!.toFixed(6)}
                  </span>
                  <a
                    href={`https://www.google.com/maps?q=${project.lat},${project.lng}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
                  >
                    Mở Google Maps
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </>
              ) : (
                <span className="text-slate-400">Chưa ghim tọa độ</span>
              )}
            </dd>
          </div>
        </dl>
      </section>

      <section>
        <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
          Tài chính tổng hợp (Rollup)
        </h3>
        <div className="mt-2 grid grid-cols-2 gap-2.5">
          {financeCards.map((card) => (
            <div key={card.label} className="rounded-xl border border-slate-200 bg-white p-3">
              <p className="text-[11px] text-slate-500">{card.label}</p>
              <p className={`mt-1 text-sm font-bold tabular-nums ${card.tone}`}>{card.value}</p>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
          Cảnh báo ngân sách
        </h3>
        {project.finance.budgetVariances.length === 0 ? (
          <p className="mt-2 rounded-xl border border-dashed border-slate-200 p-3 text-xs text-slate-500">
            Dự án chưa khởi tạo trần ngân sách (tạo Hợp đồng để tự sinh 6 hạng mục).
          </p>
        ) : budgetWarnings.length === 0 ? (
          <p className="mt-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
            Tất cả hạng mục chi đang trong ngân sách.
          </p>
        ) : (
          <ul className="mt-2 space-y-2">
            {budgetWarnings.map((b) => (
              <li
                key={b.costCategory}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-3 py-2 text-xs"
              >
                <div>
                  <p className="font-semibold text-slate-800">
                    {COST_CATEGORY_LABELS[b.costCategory] ?? b.costCategory}
                  </p>
                  <p className="mt-0.5 text-slate-500">
                    Thực chi {formatCompactVnd(b.actualCost)} / trần{" "}
                    {formatCompactVnd(b.budgetCap)} ({b.utilizationPct}%)
                  </p>
                </div>
                <StatusBadge value={b.alertStatus} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function BoqTab({ data, projectCode }: { data: ProjectDrawerData; projectCode?: string }) {
  if (!data.boq.hasBoq) {
    return (
      <p className="rounded-xl border border-dashed border-slate-200 p-4 text-xs text-slate-500">
        Dự án chưa có phiên bản BOQ. Vào tab BOQ & rã Kit trong hồ sơ dự án để nhập Excel hoặc
        thêm dòng thủ công.
      </p>
    );
  }
  return (
    <div className="space-y-2">
      <p className="text-xs text-slate-500">
        Đối soát định mức theo phiên bản BOQ mới nhất (v{data.boq.boqVersionNo}) và phiếu
        xuất/thu hồi đã ghi sổ. Đơn vị: UOM cơ bản.
      </p>
      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full min-w-[620px] border-collapse text-xs">
          <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
            <tr className="border-b border-slate-200">
              <th className="px-3 py-2 text-left">Vật tư</th>
              <th className="px-3 py-2 text-right">Định mức</th>
              <th className="px-3 py-2 text-right">Đã xuất</th>
              <th className="px-3 py-2 text-right">Thu hồi</th>
              <th className="px-3 py-2 text-right">Còn lại</th>
            </tr>
          </thead>
          <tbody>
            {data.boq.rows.map((row) => {
              const over = row.remainingBaseQty < -0.0001;
              const exhausted = !over && Math.abs(row.remainingBaseQty) <= 0.0001;
              return (
                <tr key={row.itemId} className="border-b border-slate-100 last:border-b-0">
                  <td className="px-3 py-2">
                    <Link
                      href={`/warehouse?tab=catalog&q=${encodeURIComponent(row.sku)}`}
                      className="font-semibold text-slate-800 hover:text-emerald-700 hover:underline"
                    >
                      {row.name}
                    </Link>
                    <p className="mt-0.5 font-mono text-[10px] text-slate-500">
                      <Link
                        href={`/warehouse?tab=stock&q=${encodeURIComponent(row.sku)}${projectCode ? `&project=${encodeURIComponent(projectCode)}` : ""}`}
                        className="hover:text-emerald-700 hover:underline"
                      >
                        {row.sku}
                      </Link>{" "}
                      · {row.baseUom}
                    </p>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                    {formatNumber(row.allowedBaseQty)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                    {formatNumber(row.issuedBaseQty)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                    {formatNumber(row.returnedBaseQty)}
                  </td>
                  <td
                    className={`px-3 py-2 text-right font-semibold tabular-nums ${
                      over
                        ? "text-rose-600"
                        : exhausted
                          ? "text-amber-600"
                          : "text-emerald-700"
                    }`}
                  >
                    {formatNumber(row.remainingBaseQty)}
                    {over && <span className="ml-1 text-[10px]">(vượt)</span>}
                  </td>
                </tr>
              );
            })}
            {data.boq.rows.length === 0 && (
              <tr>
                <td colSpan={5} className="px-3 py-6 text-center text-slate-500">
                  BOQ không có dòng vật tư nào.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function WalletTab({ data }: { data: ProjectDrawerData }) {
  const summaryCards = [
    { label: "Đã tạm ứng (giải ngân)", value: formatVnd(data.walletSummary.totalAdvanced) },
    { label: "Đã duyệt chi", value: formatVnd(data.walletSummary.totalSpent) },
    { label: "Đề xuất tạm ứng chờ duyệt", value: String(data.walletSummary.pendingAdvanceCount) },
    { label: "Phiếu chi chờ duyệt", value: String(data.walletSummary.pendingClaimCount) },
  ];
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2.5">
        {summaryCards.map((c) => (
          <div key={c.label} className="rounded-xl border border-slate-200 bg-white p-3">
            <p className="text-[11px] text-slate-500">{c.label}</p>
            <p className="mt-1 text-sm font-bold tabular-nums text-slate-900">{c.value}</p>
          </div>
        ))}
      </div>

      <section>
        <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
          <Wallet className="h-3.5 w-3.5" />
          Đề xuất tạm ứng
        </h3>
        {data.advanceRequests.length === 0 ? (
          <p className="mt-2 rounded-xl border border-dashed border-slate-200 p-3 text-xs text-slate-500">
            Chưa có đề xuất tạm ứng nào cho dự án này.
          </p>
        ) : (
          <ul className="mt-2 space-y-2">
            {data.advanceRequests.slice(0, 10).map((a) => (
              <li
                key={a.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-slate-800">
                    <Link
                      href={`/print/advance/${a.id}`}
                      target="_blank"
                      className="font-mono text-[11px] text-emerald-700 hover:underline"
                    >
                      {a.requestNo}
                    </Link>{" "}
                    · {a.engineerName}
                  </p>
                  <p className="mt-0.5 truncate text-slate-500">{a.purpose}</p>
                  <p className="mt-0.5 text-[11px] text-slate-400">{formatDateVN(a.createdAt)}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-bold tabular-nums text-slate-900">{formatCompactVnd(a.amount)}</p>
                  <div className="mt-1">
                    <StatusBadge value={a.status} />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
          <FileText className="h-3.5 w-3.5" />
          Phiếu khai báo chi
        </h3>
        {data.expenseClaims.length === 0 ? (
          <p className="mt-2 rounded-xl border border-dashed border-slate-200 p-3 text-xs text-slate-500">
            Chưa có phiếu chi nào cho dự án này.
          </p>
        ) : (
          <ul className="mt-2 space-y-2">
            {data.expenseClaims.slice(0, 10).map((c) => (
              <li
                key={c.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-slate-800">
                    <Link
                      href={`/print/claim/${c.id}`}
                      target="_blank"
                      className="font-mono text-[11px] text-emerald-700 hover:underline"
                    >
                      {c.claimNo}
                    </Link>{" "}
                    ·{" "}
                    {c.engineerName} · {c.categoryName}
                  </p>
                  <p className="mt-0.5 truncate text-slate-500">{c.description}</p>
                  <p className="mt-0.5 text-[11px] text-slate-400">{formatDateVN(c.expenseDate)}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-bold tabular-nums text-slate-900">{formatCompactVnd(c.amount)}</p>
                  <div className="mt-1">
                    <StatusBadge value={c.status} />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export function SiteTab({ data, projectId }: { data: ProjectDrawerData; projectId?: string }) {
  return (
    <div className="space-y-4">
      <section>
        <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
          Nhật ký thi công gần nhất
        </h3>
        {data.dailyReports.length === 0 ? (
          <p className="mt-2 rounded-xl border border-dashed border-slate-200 p-4 text-xs text-slate-500">
            Chưa có báo cáo DSR nào cho dự án này.
          </p>
        ) : (
          <ul className="mt-2 space-y-2">
            {data.dailyReports.map((r) => (
              <li key={r.id} className="rounded-xl border border-slate-200 px-3 py-2 text-xs">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-800">
                      <Link
                        href={`/print/dsr/${r.id}`}
                        target="_blank"
                        className="font-mono text-[11px] text-emerald-700 hover:underline"
                      >
                        {r.reportNo}
                      </Link>{" "}
                      ·{" "}
                      {formatDateVN(r.reportDate)}
                    </p>
                    <p className="mt-0.5 text-slate-700">
                      {r.workTitle} — {formatNumber(r.qtyDoneToday)} {r.uom}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {r.workerCount} nhân công · Lương {formatCompactVnd(r.laborCost)}
                    </p>
                    {r.issues && (
                      <p className="mt-1 rounded-md bg-amber-50 px-2 py-1 text-[11px] text-amber-800">
                        Vướng mắc: {r.issues}
                      </p>
                    )}
                  </div>
                  <StatusBadge value={r.status} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
          Phát sinh Variation Order (VO)
        </h3>
        {data.variationOrders.length === 0 ? (
          <p className="mt-2 rounded-xl border border-dashed border-slate-200 p-4 text-xs text-slate-500">
            Chưa có phát sinh VO nào.
          </p>
        ) : (
          <ul className="mt-2 space-y-2">
            {data.variationOrders.map((v) => (
              <li
                key={v.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-slate-800">
                    {projectId ? (
                      <Link
                        href={`/projects/${projectId}?tab=execution`}
                        className="font-mono text-[11px] text-emerald-700 hover:underline"
                      >
                        {v.voNo}
                      </Link>
                    ) : (
                      <span className="font-mono text-[11px] text-emerald-700">{v.voNo}</span>
                    )}{" "}
                    ·{" "}
                    {VO_REASON_LABELS[v.reason] ?? v.reason}
                  </p>
                  <p className="mt-0.5 text-slate-700">{v.description}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Bán {formatCompactVnd(v.sellDelta)} · Chi phí {formatCompactVnd(v.costDelta)}
                    {v.daysExtension > 0 ? ` · +${v.daysExtension} ngày` : ""}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <StatusBadge value={v.status} />
                  <p className="mt-1 text-[10px] text-slate-400">{formatDateVN(v.createdAt)}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export function CommentsTab({
  projectId,
  comments,
  viewer,
  onReload,
}: {
  projectId: string;
  comments: ProjectDrawerData["comments"];
  viewer: { id: string; role: string };
  onReload: () => void;
}) {
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const trimmed = body.trim();
    if (trimmed.length < 2) {
      setError("Nội dung bình luận tối thiểu 2 ký tự");
      return;
    }
    const fd = new FormData();
    fd.set("projectId", projectId);
    fd.set("body", trimmed);
    startTransition(async () => {
      const res = await addProjectCommentAction(fd);
      if (!res.ok) {
        setError(res.error ?? "Không gửi được bình luận");
        return;
      }
      setBody("");
      onReload();
    });
  }

  function handleDelete(commentId: string) {
    setError(null);
    setDeletingId(commentId);
    const fd = new FormData();
    fd.set("commentId", commentId);
    void deleteProjectCommentAction(fd).then((res) => {
      setDeletingId(null);
      if (!res.ok) {
        setError(res.error ?? "Không xóa được bình luận");
        return;
      }
      onReload();
    });
  }

  return (
    <div className="space-y-3">
      <form onSubmit={handleSubmit} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
        <textarea
          value={body}
          onChange={(event) => setBody(event.target.value)}
          rows={2}
          maxLength={2000}
          placeholder="Ghi chú điều phối, vướng mắc hiện trường, nhắc việc... (mọi vai trò đều bình luận được)"
          className="w-full resize-y rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
        />
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-500">{body.length}/2000 ký tự</span>
          <button
            type="submit"
            disabled={pending}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            {pending ? "Đang gửi..." : "Gửi bình luận"}
          </button>
        </div>
        {error && <p className="mt-2 text-xs font-medium text-rose-600">{error}</p>}
      </form>

      {comments.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
          Chưa có bình luận nào. Hãy là người đầu tiên trao đổi về dự án này.
        </p>
      ) : (
        <ul className="space-y-2">
          {comments.map((c) => {
            const canDelete = c.authorId === viewer.id || viewer.role === "DIRECTOR";
            return (
              <li key={c.id} className="rounded-xl border border-slate-200 px-3 py-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-slate-800">
                    {c.authorName}
                    <span className="ml-2 font-normal text-[11px] text-slate-400">
                      {formatDateTimeVN(c.createdAt)}
                    </span>
                  </p>
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => handleDelete(c.id)}
                      disabled={deletingId === c.id}
                      className="rounded-md border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-500 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                    >
                      {deletingId === c.id ? "Đang xóa..." : "Xóa"}
                    </button>
                  )}
                </div>
                <p className="mt-1.5 whitespace-pre-wrap text-slate-700">{c.body}</p>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function MembersTab({
  projectId,
  members,
  users,
  viewer,
  onReload,
}: {
  projectId: string;
  members: ProjectDrawerData["members"];
  users: UserOption[];
  viewer: { id: string; role: string };
  onReload: () => void;
}) {
  const canManage = viewer.role === "DIRECTOR" || viewer.role === "PM_SITE";
  const [userId, setUserId] = useState("");
  const [roleInProject, setRoleInProject] = useState("MEMBER");
  const [note, setNote] = useState("");
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement | null>(null);
  const formCardRef = useRef<HTMLDivElement | null>(null);

  const editingMember = editingUserId
    ? members.find((m) => m.userId === editingUserId) ?? null
    : null;
  const selectedExisting = userId ? members.find((m) => m.userId === userId) ?? null : null;

  function resetForm() {
    setUserId("");
    setRoleInProject("MEMBER");
    setNote("");
    setEditingUserId(null);
  }

  function handleUserSelect(nextUserId: string) {
    setError(null);
    setNotice(null);
    setUserId(nextUserId);
    const existing = nextUserId ? members.find((m) => m.userId === nextUserId) : null;
    if (existing) {
      // Chọn người đã có trong dự án → nạp sẵn vai trò & ghi chú để sửa
      setRoleInProject(existing.roleInProject);
      setNote(existing.note ?? "");
      setEditingUserId(existing.userId);
    } else {
      setEditingUserId(null);
      if (!nextUserId) {
        setRoleInProject("MEMBER");
        setNote("");
      }
    }
  }

  function startEdit(member: ProjectDrawerData["members"][number]) {
    setError(null);
    setNotice(null);
    setUserId(member.userId);
    setRoleInProject(member.roleInProject);
    setNote(member.note ?? "");
    setEditingUserId(member.userId);
    formCardRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    formRef.current?.querySelector<HTMLSelectElement>("select")?.focus();
  }

  function handleAssign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    if (!userId) {
      setError("Chọn thành viên cần phân công");
      return;
    }
    const targetName =
      users.find((u) => u.id === userId)?.name ?? selectedExisting?.userName ?? "thành viên";
    const wasEditing = !!selectedExisting;
    const fd = new FormData();
    fd.set("projectId", projectId);
    fd.set("userId", userId);
    fd.set("roleInProject", roleInProject);
    fd.set("note", note.trim());
    startTransition(async () => {
      const res = await assignProjectMemberAction(fd);
      if (!res.ok) {
        setError(res.error ?? "Không phân công được");
        return;
      }
      resetForm();
      setNotice(
        wasEditing
          ? `Đã cập nhật phân công của ${targetName}.`
          : `Đã phân công ${targetName} vào dự án.`
      );
      onReload();
    });
  }

  function handleRemove(member: ProjectDrawerData["members"][number]) {
    if (!window.confirm(`Gỡ ${member.userName} khỏi dự án?`)) return;
    setError(null);
    setNotice(null);
    setRemovingId(member.id);
    const fd = new FormData();
    fd.set("memberId", member.id);
    void removeProjectMemberAction(fd).then((res) => {
      setRemovingId(null);
      if (!res.ok) {
        setError(res.error ?? "Không gỡ được phân công");
        return;
      }
      if (editingUserId === member.userId) resetForm();
      setNotice(`Đã gỡ ${member.userName} khỏi dự án.`);
      onReload();
    });
  }

  return (
    <div className="space-y-4">
      {canManage ? (
        <div ref={formCardRef}>
          <form
            ref={formRef}
            onSubmit={handleAssign}
            className={`space-y-2.5 rounded-xl border p-3 ${
              editingUserId
                ? "border-emerald-300 bg-emerald-50/40"
                : "border-slate-200 bg-slate-50/60"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-700">
                {editingMember
                  ? `Sửa phân công: ${editingMember.userName}`
                  : "Phân công kỹ sư / thành viên vào dự án"}
              </p>
              <div className="flex items-center gap-2">
              {viewer.role === "DIRECTOR" && (
                <Link
                  href="/staff"
                  className="text-[11px] font-medium text-emerald-700 hover:underline"
                >
                  Quản lý nhân viên →
                </Link>
              )}
              {editingUserId && (
                <button
                  type="button"
                  onClick={() => {
                    resetForm();
                    setError(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                >
                  <X className="h-3 w-3" />
                  Hủy sửa
                </button>
              )}
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <select
                value={userId}
                onChange={(event) => handleUserSelect(event.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700 outline-none focus:border-emerald-500"
                aria-label="Chọn thành viên"
              >
                <option value="">— Chọn người —</option>
                {users.map((u) => {
                  const assigned = members.some((m) => m.userId === u.id);
                  return (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.email}){assigned ? " ✓ đã phân công" : ""}
                    </option>
                  );
                })}
              </select>
              <select
                value={roleInProject}
                onChange={(event) => setRoleInProject(event.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700 outline-none focus:border-emerald-500"
                aria-label="Vai trò trong dự án"
              >
                {PROJECT_ROLE_OPTIONS.map((role) => (
                  <option key={role} value={role}>
                    {PROJECT_ROLE_LABELS[role] ?? role}
                  </option>
                ))}
              </select>
            </div>
            <input
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={300}
              placeholder="Ghi chú phân công (tùy chọn)"
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700 outline-none focus:border-emerald-500"
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500">
                {selectedExisting
                  ? "Người này đã có trong dự án — bấm Lưu để cập nhật vai trò / ghi chú."
                  : "Chọn người, vai trò rồi bấm Phân công để thêm vào dự án."}
              </span>
              <button
                type="submit"
                disabled={pending}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <UserPlus className="h-3.5 w-3.5" />
                {pending ? "Đang lưu..." : selectedExisting ? "Lưu cập nhật" : "Phân công"}
              </button>
            </div>
            {error && <p className="text-xs font-medium text-rose-600">{error}</p>}
          </form>
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-slate-200 p-3 text-xs text-slate-500">
          Chỉ Giám đốc hoặc Chỉ huy trưởng (PM_SITE) được phân công thành viên vào dự án.
        </p>
      )}

      {notice && (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
          {notice}
        </p>
      )}

      {members.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
          Chưa có kỹ sư nào được phân công vào dự án.
        </p>
      ) : (
        <ul className="space-y-2">
          {members.map((m) => {
            const isEditing = editingUserId === m.userId;
            return (
              <li
                key={m.id}
                className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-xs ${
                  isEditing ? "border-emerald-400 bg-emerald-50/50" : "border-slate-200"
                }`}
              >
                <div className="min-w-0">
                  <p className="font-semibold text-slate-800">
                    {m.userName}
                    {m.userId === viewer.id && (
                      <span className="ml-1.5 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">
                        Bạn
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-slate-500">{m.email}</p>
                  {m.note && <p className="mt-0.5 text-[11px] text-slate-500">Ghi chú: {m.note}</p>}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                    {PROJECT_ROLE_LABELS[m.roleInProject] ?? m.roleInProject}
                  </span>
                  {canManage && (
                    <>
                      <button
                        type="button"
                        onClick={() => startEdit(m)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                      >
                        <Pencil className="h-3 w-3" />
                        Sửa
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemove(m)}
                        disabled={removingId === m.id}
                        className="rounded-md border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-500 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                      >
                        {removingId === m.id ? "..." : "Gỡ"}
                      </button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {!canManage && error && <p className="text-xs font-medium text-rose-600">{error}</p>}
    </div>
  );
}

export function AuditTab({ logs }: { logs: ProjectDrawerData["auditLogs"] }) {
  if (logs.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
        Chưa có lịch sử thao tác nào được ghi nhận cho dự án.
      </p>
    );
  }
  return (
    <ul className="space-y-2">
      {logs.map((log) => (
        <li key={log.id} className="rounded-xl border border-slate-200 px-3 py-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <span className="font-semibold text-slate-800">
              {BRIEF_ACTION_LABELS[log.action] ?? log.action}
            </span>
            <span className="text-[11px] text-slate-400">{formatDateTimeVN(log.createdAt)}</span>
          </div>
          <p className="mt-1 text-slate-600">{log.summary}</p>
          <p className="mt-0.5 font-mono text-[10px] text-slate-400">
            {log.actorName} · {log.action} · {log.entityType}
          </p>
        </li>
      ))}
    </ul>
  );
}

export function ProjectDrawer({
  project,
  viewer,
  users,
  customers,
  provinces,
  onClose,
}: {
  project: ProjectOverviewRow;
  viewer: { id: string; name: string; role: string };
  users: UserOption[];
  customers: ProjectEditCustomerOption[];
  provinces: ProjectEditProvinceOption[];
  onClose: () => void;
}) {
  const [tab, setTab] = useState<DrawerTab>("overview");
  const [data, setData] = useState<ProjectDrawerData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    loadProjectDrawerAction(project.id)
      .then((res) => {
        if (cancelled) return;
        if (res.ok) setData(res.data);
        else setLoadError(res.error);
      })
      .catch(() => {
        if (!cancelled) setLoadError("Không tải được dữ liệu liên kết của dự án.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [project.id, reloadTick]);

  function reloadData() {
    setReloadTick((t) => t + 1);
  }

  const tabCounts: Partial<Record<DrawerTab, number>> = data
    ? {
        comments: data.comments.length,
        members: data.members.length,
        audit: data.auditLogs.length,
      }
    : {};

  const canEditProject =
    viewer.role === "DIRECTOR" ||
    viewer.role === "SALES" ||
    (viewer.role === "PM_SITE" &&
      !!data?.members.some((m) => m.userId === viewer.id && m.roleInProject === "PM"));

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true">
      <button
        type="button"
        aria-label="Đóng chi tiết dự án"
        className="absolute inset-0 bg-slate-900/35 backdrop-blur-[1px]"
        onClick={onClose}
      />
      <aside className="relative z-10 flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl lg:max-w-3xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-bold text-emerald-700">{project.code}</span>
              <StatusBadge value={project.segment} />
              <StatusBadge value={project.status} />
            </div>
            <h2 className="mt-1.5 text-lg font-bold text-slate-900">{project.name}</h2>
            <p className="mt-0.5 text-xs text-slate-500">Chủ đầu tư: {project.customerName}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {canEditProject && (
              <ProjectEditForm
                project={{
                  id: project.id,
                  code: project.code,
                  name: project.name,
                  customerId: project.customerId,
                  segment: project.segment,
                  status: project.status,
                  provinceCode: project.provinceCode,
                  communeCode: project.communeCode,
                  siteAddress: project.siteAddress,
                  addressDetail: project.addressDetail,
                  lat: project.lat,
                  lng: project.lng,
                  siteRadiusM: project.siteRadiusM,
                  totalAreaM2: project.totalAreaM2,
                  pmName: project.pmName,
                  designEngineerName: project.designEngineerName,
                  startDate: project.startDate ? project.startDate.slice(0, 10) : null,
                  targetEndDate: project.targetEndDate ? project.targetEndDate.slice(0, 10) : null,
                }}
                customers={customers}
                provinces={provinces}
                size="sm"
              />
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100"
              aria-label="Đóng"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div role="tablist" aria-label="Thông tin liên kết dự án" className="flex gap-1 overflow-x-auto border-b border-slate-200 px-3">
          {TABS.map((t) => {
            const active = tab === t.id;
            const count = tabCounts[t.id];
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(t.id)}
                className={`whitespace-nowrap border-b-2 px-2.5 py-2.5 text-xs font-semibold transition-colors ${
                  active
                    ? "border-emerald-600 text-emerald-700"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                {t.label}
                {count != null ? ` (${count})` : ""}
              </button>
            );
          })}
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {tab === "overview" && <OverviewTab project={project} />}

          {tab !== "overview" && !data && (loading || loadError) && (
            <DataPlaceholder loading={loading} error={loadError} />
          )}

          {tab === "boq" && data && <BoqTab data={data} projectCode={project.code} />}

          {tab === "wallet" && data && <WalletTab data={data} />}

          {tab === "site" && data && <SiteTab data={data} projectId={project.id} />}

          {tab === "comments" && data && (
            <CommentsTab
              projectId={project.id}
              comments={data.comments}
              viewer={viewer}
              onReload={reloadData}
            />
          )}

          {tab === "members" && data && (
            <MembersTab
              projectId={project.id}
              members={data.members}
              users={users}
              viewer={viewer}
              onReload={reloadData}
            />
          )}

          {tab === "audit" && data && <AuditTab logs={data.auditLogs} />}
        </div>

        <div className="border-t border-slate-200 bg-slate-50 px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/projects/${project.id}`}
              onClick={onClose}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              Mở hồ sơ đầy đủ (BOQ, HĐ, Zone)
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
            <Link
              href={`/warehouse?tab=boq&project=${encodeURIComponent(project.code)}`}
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              Kho & định mức BOQ
            </Link>
            <Link
              href={`/procurement?tab=mr&project=${encodeURIComponent(project.code)}`}
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              Mua hàng / PO
            </Link>
            <Link
              href={`/wallet?project=${encodeURIComponent(project.code)}`}
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              Ví tạm ứng
            </Link>
            <Link
              href={`/site-work?q=${encodeURIComponent(project.code)}`}
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              Nhật ký thi công
            </Link>
            <Link
              href={`/qaqc?project=${encodeURIComponent(project.code)}`}
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              QA/QC
            </Link>
          </div>
        </div>
      </aside>
    </div>
  );
}
