"use client";

import Link from "next/link";
import { type FormEvent, useState, useTransition } from "react";
import {
  createMaterialRequestAction,
  createPurchaseOrderAction,
  createSupplierAction,
  createSupplierInvoiceAction,
  deleteMaterialRequestAction,
  deletePurchaseOrderAction,
  deleteSupplierAction,
  deleteSupplierInvoiceAction,
  paySupplierInvoiceAction,
  receivePurchaseOrderAction,
  receivePurchaseOrderPartialAction,
  updateSupplierAction,
  updateSupplierInvoiceAction,
  voidSupplierPaymentAction,
} from "@/app/procurement-actions";
import { ActionButton, EditModalButton } from "@/components/edit-modal";
import { SmartGrid, type SmartGridColumn } from "@/components/smart-grid";
import { StatusBadge } from "@/components/status-badge";
import { InlineActionButton } from "@/components/wallet-inline-actions";
import { formatCompactVnd, formatNumber, formatVnd } from "@/lib/format";

const MR_TYPE_LABELS: Record<string, string> = {
  ISSUE_FROM_STOCK: "Xuất từ kho",
  PURCHASE: "Đề nghị mua hàng",
};

export interface ProcProjectOpt {
  id: string;
  code: string;
  name: string;
}

export interface ProcItemOpt {
  id: string;
  sku: string;
  name: string;
  baseUom: string;
  listPrice: number;
  standardCost: number;
}

export interface ProcSupplierRow {
  id: string;
  code: string;
  name: string;
  brandSpecialty: string | null;
  phone: string | null;
  paymentTerms: string | null;
  leadTimeDays: number;
}

export interface MrGridRow {
  id: string;
  mrNo: string;
  projectId: string;
  projectCode: string;
  projectName: string;
  requestedBy: string;
  requestType: string;
  status: string;
  overBoqFlag: boolean;
  neededDate: string | null;
  createdAt: string;
  poNos: string[];
  lines: { sku: string; name: string; qty: number; uom: string; boqAllowedBaseQty: number }[];
}

export interface PoGridRow {
  id: string;
  poNo: string;
  supplierName: string;
  projectCode: string;
  materialRequestNo: string | null;
  status: string;
  expectedDeliveryDate: string | null;
  totalAmount: number;
  createdAt: string;
  lines: {
    lineId: string;
    sku: string;
    itemName: string;
    qty: number;
    uom: string;
    unitPrice: number;
    receivedBaseQty: number;
  }[];
}

export interface InvoiceGridRow {
  id: string;
  invoiceNo: string;
  supplierName: string;
  projectCode: string;
  poNo: string | null;
  amount: number;
  vatRate: number;
  vatAmount: number;
  paidAmount: number;
  outstanding: number;
  dueDate: string | null;
  status: string;
  notes: string | null;
  payments: Array<{
    id: string;
    paymentNo: string;
    amount: number;
    paidAt: string;
    createdBy: string;
  }>;
}

function ReceivePartialForm({
  po,
  warehouseId,
}: {
  po: PoGridRow;
  warehouseId: string;
}) {
  const pendingLines = po.lines.filter((l) => l.qty - l.receivedBaseQty > 0.0001);
  const [qtys, setQtys] = useState<Record<string, string>>(() =>
    Object.fromEntries(pendingLines.map((l) => [l.lineId, String(Math.max(0, l.qty - l.receivedBaseQty))]))
  );
  const [message, setMessage] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  if (pendingLines.length === 0) return null;

  function handlePartial() {
    setMessage(null);
    const linesPayload = pendingLines
      .map((l) => ({ lineId: l.lineId, qty: Number(qtys[l.lineId] ?? 0) }))
      .filter((l) => l.qty > 0);
    if (linesPayload.length === 0) {
      setMessage({ tone: "err", text: "Nhập số lượng > 0 cho ít nhất 1 dòng" });
      return;
    }
    const fd = new FormData();
    fd.set("poId", po.id);
    fd.set("warehouseId", warehouseId);
    fd.set("linesJson", JSON.stringify(linesPayload));
    startTransition(async () => {
      const res = await receivePurchaseOrderPartialAction(fd);
      if (res.ok) setMessage({ tone: "ok", text: res.message ?? "Đã nhập kho" });
      else setMessage({ tone: "err", text: res.error ?? "Không nhập kho được" });
    });
  }

  return (
    <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 text-xs">
      <h3 className="font-semibold text-slate-800">Nhập kho một phần / theo số lượng</h3>
      {message && (
        <p className={`rounded-lg border px-2.5 py-1.5 ${message.tone === "ok" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-rose-200 bg-rose-50 text-rose-700"}`}>
          {message.text}
        </p>
      )}
      <ul className="space-y-1.5">
        {pendingLines.map((l) => (
          <li key={l.lineId} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
            <span className="min-w-0 truncate">
              <strong className="font-mono text-[10px] text-emerald-700">{l.sku}</strong> · {l.itemName}{" "}
              <span className="text-slate-500">
                (còn {formatNumber(Math.max(0, l.qty - l.receivedBaseQty))} {l.uom})
              </span>
            </span>
            <input
              type="number"
              min="0"
              step="any"
              value={qtys[l.lineId] ?? ""}
              onChange={(event) => setQtys((prev) => ({ ...prev, [l.lineId]: event.target.value }))}
              className="w-24 shrink-0 rounded-lg border border-slate-300 px-2 py-1 text-right text-xs"
            />
          </li>
        ))}
      </ul>
      <button
        type="button"
        disabled={pending}
        onClick={handlePartial}
        className="w-full rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
      >
        {pending ? "Đang nhập kho..." : "Nhập kho theo số lượng đã nhập"}
      </button>
    </div>
  );
}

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

function newKey(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function ProcurementWorkspace({
  projects,
  items,
  suppliers,
  warehouses,
  materialRequests,
  purchaseOrders,
  supplierInvoices,
  canManageSupplier,
  canCreateMr,
  canCreatePo,
  canReceive,
  canPayInvoice,
}: {
  projects: ProcProjectOpt[];
  items: ProcItemOpt[];
  suppliers: ProcSupplierRow[];
  warehouses: { id: string; code: string; name: string; warehouseType: string }[];
  materialRequests: MrGridRow[];
  purchaseOrders: PoGridRow[];
  supplierInvoices: InvoiceGridRow[];
  canManageSupplier: boolean;
  canCreateMr: boolean;
  canCreatePo: boolean;
  canReceive: boolean;
  canPayInvoice: boolean;
}) {
  const [message, setMessage] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const [formTab, setFormTab] = useState<"NONE" | "SUPPLIER" | "MR" | "PO" | "INVOICE">("NONE");
  const toggleFormTab = (tab: typeof formTab) => {
    setMessage(null);
    setFormTab((prev) => (prev === tab ? "NONE" : tab));
  };
  const canCreateInvoice = canCreatePo || canPayInvoice;
  const formTabButtonClass = (active: boolean) =>
    `rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
      active
        ? "border-emerald-600 bg-emerald-600 text-white"
        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
    }`;
  const defaultWarehouseId =
    warehouses.find((w) => w.warehouseType === "MAIN")?.id ?? warehouses[0]?.id ?? "";

  // Supplier form state
  const [supName, setSupName] = useState("");
  const [supBrand, setSupBrand] = useState("");
  const [supPhone, setSupPhone] = useState("");

  // MR form state
  const [mrProjectId, setMrProjectId] = useState(projects[0]?.id ?? "");
  const [mrType, setMrType] = useState("PURCHASE");
  const [mrNeededDate, setMrNeededDate] = useState("");
  const [mrLines, setMrLines] = useState<Array<{ key: string; itemId: string; qty: string }>>([
    { key: newKey(), itemId: items[0]?.id ?? "", qty: "1" },
  ]);

  // PO form state
  const [poSupplierId, setPoSupplierId] = useState(suppliers[0]?.id ?? "");
  const [poProjectId, setPoProjectId] = useState("");
  const [poMrId, setPoMrId] = useState("");
  const [poExpected, setPoExpected] = useState("");
  const [poWarehouseId, setPoWarehouseId] = useState(defaultWarehouseId);
  const [poLines, setPoLines] = useState<Array<{ key: string; itemId: string; qty: string; unitPrice: string }>>([
    { key: newKey(), itemId: items[0]?.id ?? "", qty: "1", unitPrice: String(items[0]?.standardCost ?? 0) },
  ]);

  const poTotal = poLines.reduce((sum, l) => sum + (Number(l.qty) || 0) * (Number(l.unitPrice) || 0), 0);
  const eligibleMrs = materialRequests.filter(
    (mr) => mr.status !== "FULFILLED" && (!poProjectId || mr.projectId === poProjectId)
  );

  // Supplier invoice form state
  const [invSupplierId, setInvSupplierId] = useState(suppliers[0]?.id ?? "");
  const [invProjectId, setInvProjectId] = useState("");
  const [invPoId, setInvPoId] = useState("");
  const [invNo, setInvNo] = useState("");
  const [invAmount, setInvAmount] = useState("");
  const [invVatRate, setInvVatRate] = useState("8");
  const [invDueDate, setInvDueDate] = useState("");
  const [invNotes, setInvNotes] = useState("");

  function submitInvoice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    const fd = new FormData();
    fd.set("supplierId", invSupplierId);
    if (invProjectId) fd.set("projectId", invProjectId);
    if (invPoId) fd.set("poId", invPoId);
    fd.set("invoiceNo", invNo);
    fd.set("amount", invAmount);
    fd.set("vatRate", invVatRate);
    if (invDueDate) fd.set("dueDate", invDueDate);
    if (invNotes) fd.set("notes", invNotes);
    startTransition(async () => {
      const res = await createSupplierInvoiceAction(fd);
      if (res.ok) {
        setMessage({ tone: "ok", text: res.message ?? "Đã ghi nhận hóa đơn NCC." });
        setInvNo("");
        setInvAmount("");
        setInvNotes("");
        setInvDueDate("");
        setInvVatRate("8");
        setFormTab("NONE");
      } else {
        setMessage({ tone: "err", text: res.error ?? "Không ghi nhận được hóa đơn NCC" });
      }
    });
  }

  function submitSupplier(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    const fd = new FormData(event.currentTarget);
    startTransition(async () => {
      const res = await createSupplierAction(fd);
      if (res.ok) {
        setMessage({ tone: "ok", text: "Đã thêm nhà cung cấp." });
        setSupName("");
        setSupBrand("");
        setSupPhone("");
        setFormTab("NONE");
      } else {
        setMessage({ tone: "err", text: res.error ?? "Không thêm được nhà cung cấp" });
      }
    });
  }

  function submitMr(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    const fd = new FormData();
    fd.set("projectId", mrProjectId);
    fd.set("requestType", mrType);
    if (mrNeededDate) fd.set("neededDate", mrNeededDate);
    fd.set(
      "linesJson",
      JSON.stringify(mrLines.map((l) => ({ itemId: l.itemId, qty: l.qty })))
    );
    startTransition(async () => {
      const res = await createMaterialRequestAction(fd);
      if (res.ok) {
        setMessage({ tone: "ok", text: res.message ?? "Đã tạo yêu cầu vật tư." });
        setMrLines([{ key: newKey(), itemId: items[0]?.id ?? "", qty: "1" }]);
        setFormTab("NONE");
      } else {
        setMessage({ tone: "err", text: res.error ?? "Không tạo được yêu cầu vật tư" });
      }
    });
  }

  function submitPo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    const fd = new FormData();
    fd.set("supplierId", poSupplierId);
    if (poProjectId) fd.set("projectId", poProjectId);
    if (poMrId) fd.set("materialRequestId", poMrId);
    if (poExpected) fd.set("expectedDeliveryDate", poExpected);
    fd.set(
      "linesJson",
      JSON.stringify(poLines.map((l) => ({ itemId: l.itemId, qty: l.qty, unitPrice: l.unitPrice })))
    );
    startTransition(async () => {
      const res = await createPurchaseOrderAction(fd);
      if (res.ok) {
        setMessage({ tone: "ok", text: res.message ?? "Đã tạo đơn mua hàng." });
        setPoLines([
          {
            key: newKey(),
            itemId: items[0]?.id ?? "",
            qty: "1",
            unitPrice: String(items[0]?.standardCost ?? 0),
          },
        ]);
        setFormTab("NONE");
      } else {
        setMessage({ tone: "err", text: res.error ?? "Không tạo được đơn mua hàng" });
      }
    });
  }

  const invoiceColumns: SmartGridColumn<InvoiceGridRow>[] = [
    {
      id: "invoiceNo",
      header: "Số hóa đơn",
      value: (r) => r.invoiceNo,
      cell: (r) => <span className="font-mono text-xs font-bold text-slate-900">{r.invoiceNo}</span>,
    },
    {
      id: "supplierName",
      header: "Nhà cung cấp",
      value: (r) => r.supplierName,
      groupable: true,
      cell: (r) => <span className="text-xs font-medium text-slate-800">{r.supplierName}</span>,
    },
    {
      id: "projectCode",
      header: "Dự án / PO",
      value: (r) => `${r.projectCode} ${r.poNo ?? ""}`,
      cell: (r) => (
        <span className="text-xs text-slate-700">
          {r.projectCode !== "—" ? (
            <Link
              href={`/projects?q=${encodeURIComponent(r.projectCode)}`}
              onClick={(e) => e.stopPropagation()}
              className="font-mono text-[11px] font-bold text-emerald-700 hover:underline"
            >
              {r.projectCode}
            </Link>
          ) : (
            <span className="font-mono text-[11px] text-slate-400">—</span>
          )}
          {r.poNo ? (
            <Link
              href={`/procurement?q=${encodeURIComponent(r.poNo)}`}
              onClick={(e) => e.stopPropagation()}
              className="ml-1 font-mono text-[10px] text-sky-700 hover:underline"
            >
              · {r.poNo}
            </Link>
          ) : null}
        </span>
      ),
      exportValue: (r) => (r.poNo ? `${r.projectCode} / ${r.poNo}` : r.projectCode),
      exportHeader: "Dự án / PO",
    },
    {
      id: "amount",
      header: "Giá trị HĐ",
      value: (r) => r.amount,
      numeric: true,
      cell: (r) => <span className="text-xs font-semibold tabular-nums text-slate-900">{formatCompactVnd(r.amount)}</span>,
      exportValue: (r) => Math.round(r.amount),
    },
    {
      id: "paidAmount",
      header: "Đã trả",
      value: (r) => r.paidAmount,
      numeric: true,
      cell: (r) => <span className="text-xs tabular-nums text-emerald-700">{formatCompactVnd(r.paidAmount)}</span>,
      exportHeader: "Đã thanh toán (VNĐ)",
      exportValue: (r) => Math.round(r.paidAmount),
    },
    {
      id: "outstanding",
      header: "Còn nợ",
      value: (r) => r.outstanding,
      numeric: true,
      cell: (r) => (
        <span className={`text-xs font-semibold tabular-nums ${r.outstanding > 0.009 ? "text-rose-600" : "text-slate-400"}`}>
          {formatCompactVnd(r.outstanding)}
        </span>
      ),
      exportHeader: "Còn nợ NCC (VNĐ)",
      exportValue: (r) => Math.round(r.outstanding),
    },
    {
      id: "dueDate",
      header: "Hạn thanh toán",
      value: (r) => r.dueDate ?? "",
      cell: (r) => <span className="text-xs text-slate-600">{formatDateVN(r.dueDate)}</span>,
      exportValue: (r) => formatDateVN(r.dueDate),
    },
    {
      id: "status",
      header: "Trạng thái",
      value: (r) => r.status,
      groupable: true,
      cell: (r) => <StatusBadge value={r.status} />,
    },
  ];

  const mrColumns: SmartGridColumn<MrGridRow>[] = [
    {
      id: "mrNo",
      header: "Số yêu cầu",
      value: (r) => r.mrNo,
      cell: (r) => (
        <div>
          <span className="font-mono text-xs font-bold text-slate-900">{r.mrNo}</span>
          {r.overBoqFlag && <span className="ml-1.5 rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-600">Vượt BOQ</span>}
        </div>
      ),
    },
    {
      id: "projectCode",
      header: "Dự án",
      value: (r) => r.projectCode,
      groupable: true,
      cell: (r) => <span className="font-mono text-[11px] font-bold text-slate-700">{r.projectCode}</span>,
    },
    {
      id: "requestType",
      header: "Loại yêu cầu",
      value: (r) => r.requestType,
      cell: (r) => <span className="text-xs text-slate-700">{MR_TYPE_LABELS[r.requestType] ?? r.requestType}</span>,
      exportValue: (r) => MR_TYPE_LABELS[r.requestType] ?? r.requestType,
    },
    {
      id: "requestedBy",
      header: "Người yêu cầu",
      value: (r) => r.requestedBy,
      cell: (r) => <span className="text-xs text-slate-700">{r.requestedBy}</span>,
    },
    {
      id: "lines",
      header: "Vật tư",
      value: (r) => r.lines.map((l) => l.name).join(", "),
      cell: (r) => (
        <span className="block max-w-[240px] truncate text-xs text-slate-700">
          {r.lines.length} dòng · {r.lines[0]?.name ?? "—"}
        </span>
      ),
      exportHeader: "Vật tư yêu cầu",
      exportValue: (r) => r.lines.map((l) => `${l.sku} × ${l.qty} ${l.uom}`).join("; "),
    },
    {
      id: "status",
      header: "Trạng thái",
      value: (r) => r.status,
      groupable: true,
      cell: (r) => <StatusBadge value={r.status} />,
    },
    {
      id: "neededDate",
      header: "Cần giao",
      value: (r) => r.neededDate ?? "",
      cell: (r) => <span className="text-xs text-slate-600">{formatDateVN(r.neededDate)}</span>,
      exportValue: (r) => formatDateVN(r.neededDate),
    },
    {
      id: "poNos",
      header: "PO liên kết",
      value: (r) => r.poNos.join(", "),
      cell: (r) =>
        r.poNos.length ? (
          <div className="flex flex-wrap gap-1">
            {r.poNos.map((poNo) => (
              <Link
                key={poNo}
                href={`/procurement?q=${encodeURIComponent(poNo)}`}
                onClick={(e) => e.stopPropagation()}
                className="font-mono text-[11px] font-semibold text-emerald-700 hover:underline"
              >
                {poNo}
              </Link>
            ))}
          </div>
        ) : (
          <span className="font-mono text-[11px] text-slate-400">—</span>
        ),
    },
  ];

  const poColumns: SmartGridColumn<PoGridRow>[] = [
    {
      id: "poNo",
      header: "Số PO",
      value: (r) => r.poNo,
      cell: (r) => <span className="font-mono text-xs font-bold text-slate-900">{r.poNo}</span>,
    },
    {
      id: "supplierName",
      header: "Nhà cung cấp",
      value: (r) => r.supplierName,
      groupable: true,
      cell: (r) => <span className="text-xs font-medium text-slate-800">{r.supplierName}</span>,
    },
    {
      id: "projectCode",
      header: "Dự án",
      value: (r) => r.projectCode,
      groupable: true,
      cell: (r) =>
        r.projectCode !== "—" ? (
          <Link
            href={`/projects?q=${encodeURIComponent(r.projectCode)}`}
            onClick={(e) => e.stopPropagation()}
            className="font-mono text-[11px] font-bold text-emerald-700 hover:underline"
          >
            {r.projectCode}
          </Link>
        ) : (
          <span className="font-mono text-[11px] text-slate-400">—</span>
        ),
    },
    {
      id: "mr",
      header: "MR liên kết",
      value: (r) => r.materialRequestNo ?? "",
      cell: (r) =>
        r.materialRequestNo ? (
          <Link
            href={`/procurement?q=${encodeURIComponent(r.materialRequestNo)}`}
            onClick={(e) => e.stopPropagation()}
            className="font-mono text-[11px] font-semibold text-sky-700 hover:underline"
          >
            {r.materialRequestNo}
          </Link>
        ) : (
          <span className="font-mono text-[11px] text-slate-400">—</span>
        ),
    },
    {
      id: "status",
      header: "Trạng thái",
      value: (r) => r.status,
      groupable: true,
      cell: (r) => <StatusBadge value={r.status} />,
    },
    {
      id: "expectedDeliveryDate",
      header: "Dự kiến giao",
      value: (r) => r.expectedDeliveryDate ?? "",
      cell: (r) => <span className="text-xs text-slate-600">{formatDateVN(r.expectedDeliveryDate)}</span>,
      exportValue: (r) => formatDateVN(r.expectedDeliveryDate),
    },
    {
      id: "totalAmount",
      header: "Tổng tiền",
      value: (r) => r.totalAmount,
      numeric: true,
      cell: (r) => <span className="text-xs font-semibold tabular-nums text-slate-900">{formatCompactVnd(r.totalAmount)}</span>,
      exportValue: (r) => Math.round(r.totalAmount),
    },
    {
      id: "received",
      header: "Đã nhận",
      value: (r) => r.lines.reduce((s, l) => s + l.receivedBaseQty, 0),
      numeric: true,
      cell: (r) => {
        const qty = r.lines.reduce((s, l) => s + l.qty, 0);
        const rec = r.lines.reduce((s, l) => s + l.receivedBaseQty, 0);
        return (
          <span className={`text-xs tabular-nums ${rec >= qty ? "text-emerald-700" : "text-amber-700"}`}>
            {formatNumber(rec)} / {formatNumber(qty)}
          </span>
        );
      },
      exportValue: (r) => `${r.lines.reduce((s, l) => s + l.receivedBaseQty, 0)}/${r.lines.reduce((s, l) => s + l.qty, 0)}`,
    },
  ];

  return (
    <div className="space-y-6">
      {message && (
        <p
          className={`rounded-lg border px-3 py-2 text-xs font-medium ${
            message.tone === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-700"
          }`}
        >
          {message.text}
        </p>
      )}

      {(canManageSupplier || canCreateMr || canCreatePo || canCreateInvoice) && (
        <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Tạo mới:
            </span>
            {canManageSupplier && (
              <button type="button" onClick={() => toggleFormTab("SUPPLIER")} className={formTabButtonClass(formTab === "SUPPLIER")}>
                + Nhà cung cấp
              </button>
            )}
            {canCreateMr && (
              <button type="button" onClick={() => toggleFormTab("MR")} className={formTabButtonClass(formTab === "MR")}>
                + Yêu cầu vật tư (MR)
              </button>
            )}
            {canCreatePo && (
              <button type="button" onClick={() => toggleFormTab("PO")} className={formTabButtonClass(formTab === "PO")}>
                + Đơn mua hàng (PO)
              </button>
            )}
            {canCreateInvoice && (
              <button type="button" onClick={() => toggleFormTab("INVOICE")} className={formTabButtonClass(formTab === "INVOICE")}>
                + Hóa đơn NCC
              </button>
            )}
          </div>

          <div className="mt-3 grid gap-4">
          {formTab === "SUPPLIER" && canManageSupplier && (
            <form onSubmit={submitSupplier} className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
              <h2 className="text-sm font-bold text-slate-900">Thêm nhà cung cấp</h2>
              <div className="mt-2.5 space-y-2.5 text-xs">
                <input value={supName} onChange={(e) => setSupName(e.target.value)} name="name" required placeholder="Tên NCC *" className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs" />
                <div className="grid grid-cols-2 gap-2">
                  <input value={supBrand} onChange={(e) => setSupBrand(e.target.value)} name="brandSpecialty" placeholder="Chuyên ngành / hãng" className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs" />
                  <input value={supPhone} onChange={(e) => setSupPhone(e.target.value)} name="phone" placeholder="SĐT" className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input name="paymentTerms" placeholder="Điều khoản TT (VD: 30 ngày)" className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs" />
                  <input name="leadTimeDays" type="number" min="0" defaultValue="7" placeholder="Thời gian giao (ngày)" className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs" />
                </div>
              </div>
              <button type="submit" disabled={pending} className="mt-3 w-full rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                {pending ? "Đang lưu..." : "Lưu nhà cung cấp"}
              </button>
            </form>
          )}

          {formTab === "MR" && canCreateMr && (
            <form onSubmit={submitMr} className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
              <h2 className="text-sm font-bold text-slate-900">Tạo yêu cầu vật tư (MR)</h2>
              <div className="mt-2.5 space-y-2.5 text-xs">
                <select value={mrProjectId} onChange={(e) => setMrProjectId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs">
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>{p.code} — {p.name}</option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <select value={mrType} onChange={(e) => setMrType(e.target.value)} className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs">
                    <option value="PURCHASE">Đề nghị mua hàng</option>
                    <option value="ISSUE_FROM_STOCK">Xuất từ kho</option>
                  </select>
                  <input type="date" value={mrNeededDate} onChange={(e) => setMrNeededDate(e.target.value)} className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs" />
                </div>
                {mrLines.map((line) => (
                  <div key={line.key} className="flex gap-1.5">
                    <select
                      value={line.itemId}
                      onChange={(e) => setMrLines((rows) => rows.map((r) => (r.key === line.key ? { ...r, itemId: e.target.value } : r)))}
                      className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                    >
                      {items.map((it) => (
                        <option key={it.id} value={it.id}>{it.sku} — {it.name}</option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min="0.01"
                      step="any"
                      value={line.qty}
                      onChange={(e) => setMrLines((rows) => rows.map((r) => (r.key === line.key ? { ...r, qty: e.target.value } : r)))}
                      placeholder="SL"
                      className="w-20 rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                    />
                    {mrLines.length > 1 && (
                      <button type="button" onClick={() => setMrLines((rows) => rows.filter((r) => r.key !== line.key))} className="rounded-md border border-slate-200 px-1.5 text-[11px] text-slate-500 hover:text-rose-600">×</button>
                    )}
                  </div>
                ))}
                <button type="button" onClick={() => setMrLines((rows) => [...rows, { key: newKey(), itemId: items[0]?.id ?? "", qty: "1" }])} className="text-[11px] font-semibold text-emerald-700">+ Thêm dòng vật tư</button>
              </div>
              <button type="submit" disabled={pending || mrLines.length === 0} className="mt-3 w-full rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                {pending ? "Đang tạo..." : "Tạo yêu cầu vật tư"}
              </button>
            </form>
          )}

          {formTab === "PO" && canCreatePo && (
            <form onSubmit={submitPo} className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
              <h2 className="text-sm font-bold text-slate-900">Tạo đơn mua hàng (PO)</h2>
              <div className="mt-2.5 space-y-2.5 text-xs">
                <select value={poSupplierId} onChange={(e) => setPoSupplierId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs">
                  {suppliers.length === 0 && <option value="">-- Chưa có NCC --</option>}
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>{s.code} — {s.name}</option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <select value={poProjectId} onChange={(e) => { setPoProjectId(e.target.value); setPoMrId(""); }} className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs">
                    <option value="">Không gắn dự án</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>{p.code} — {p.name}</option>
                    ))}
                  </select>
                  <select value={poMrId} onChange={(e) => setPoMrId(e.target.value)} className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs">
                    <option value="">Không gắn MR</option>
                    {eligibleMrs.map((mr) => (
                      <option key={mr.id} value={mr.id}>{mr.mrNo} — {mr.projectCode}</option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input type="date" value={poExpected} onChange={(e) => setPoExpected(e.target.value)} title="Ngày dự kiến giao" className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs" />
                  <select value={poWarehouseId} onChange={(e) => setPoWarehouseId(e.target.value)} className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs">
                    {warehouses.map((w) => (
                      <option key={w.id} value={w.id}>{w.code} — {w.name}</option>
                    ))}
                  </select>
                </div>
                {poLines.map((line) => (
                  <div key={line.key} className="grid grid-cols-12 gap-1.5">
                    <select
                      value={line.itemId}
                      onChange={(e) => {
                        const item = items.find((it) => it.id === e.target.value);
                        setPoLines((rows) =>
                          rows.map((r) =>
                            r.key === line.key
                              ? { ...r, itemId: e.target.value, unitPrice: String(item?.standardCost ?? r.unitPrice) }
                              : r
                          )
                        );
                      }}
                      className="col-span-6 min-w-0 rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                    >
                      {items.map((it) => (
                        <option key={it.id} value={it.id}>{it.sku} — {it.name}</option>
                      ))}
                    </select>
                    <input type="number" min="0.01" step="any" value={line.qty} onChange={(e) => setPoLines((rows) => rows.map((r) => (r.key === line.key ? { ...r, qty: e.target.value } : r)))} placeholder="SL" className="col-span-2 rounded-lg border border-slate-300 px-1.5 py-1.5 text-xs" />
                    <input type="number" min="0" step="1" value={line.unitPrice} onChange={(e) => setPoLines((rows) => rows.map((r) => (r.key === line.key ? { ...r, unitPrice: e.target.value } : r)))} placeholder="Đơn giá" className="col-span-3 rounded-lg border border-slate-300 px-1.5 py-1.5 text-xs" />
                    {poLines.length > 1 ? (
                      <button type="button" onClick={() => setPoLines((rows) => rows.filter((r) => r.key !== line.key))} className="col-span-1 rounded-md border border-slate-200 text-[11px] text-slate-500 hover:text-rose-600">×</button>
                    ) : <span className="col-span-1" />}
                  </div>
                ))}
                <div className="flex items-center justify-between">
                  <button type="button" onClick={() => setPoLines((rows) => [...rows, { key: newKey(), itemId: items[0]?.id ?? "", qty: "1", unitPrice: String(items[0]?.standardCost ?? 0) }])} className="text-[11px] font-semibold text-emerald-700">+ Thêm dòng</button>
                  <span className="text-xs font-semibold text-slate-800">Tổng: {formatVnd(poTotal)}</span>
                </div>
              </div>
              <button type="submit" disabled={pending || suppliers.length === 0} className="mt-3 w-full rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                {pending ? "Đang tạo..." : "Tạo đơn mua hàng"}
              </button>
            </form>
          )}

          {formTab === "INVOICE" && canCreateInvoice && (
            <form onSubmit={submitInvoice} className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
              <h2 className="text-sm font-bold text-slate-900">Ghi nhận công nợ NCC / HĐ đầu vào</h2>
              <div className="mt-2.5 space-y-2.5 text-xs">
                <select value={invSupplierId} onChange={(e) => { setInvSupplierId(e.target.value); setInvPoId(""); }} className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs">
                  {suppliers.length === 0 && <option value="">-- Chưa có NCC --</option>}
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>{s.code} — {s.name}</option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <input value={invNo} onChange={(e) => setInvNo(e.target.value)} required placeholder="Số hóa đơn NCC *" className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs" />
                  <input value={invAmount} onChange={(e) => setInvAmount(e.target.value)} type="number" min="1" step="1" required placeholder="Tổng tiền gồm VAT (VNĐ) *" className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs">
                    <span className="shrink-0 text-slate-500">VAT</span>
                    <select value={invVatRate} onChange={(e) => setInvVatRate(e.target.value)} className="w-full bg-transparent text-xs">
                      <option value="0">0%</option>
                      <option value="5">5%</option>
                      <option value="8">8%</option>
                      <option value="10">10%</option>
                    </select>
                  </label>
                  <p className="self-center text-[11px] text-slate-500">
                    VAT được tách từ tổng tiền hóa đơn để lên báo cáo thuế GTGT.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <select value={invProjectId} onChange={(e) => setInvProjectId(e.target.value)} className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs">
                    <option value="">Không gắn dự án</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>{p.code} — {p.name}</option>
                    ))}
                  </select>
                  <select value={invPoId} onChange={(e) => setInvPoId(e.target.value)} className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs">
                    <option value="">Không gắn PO</option>
                    {purchaseOrders
                      .filter((po) => !invSupplierId || po.supplierName === suppliers.find((s) => s.id === invSupplierId)?.name)
                      .map((po) => (
                        <option key={po.id} value={po.id}>{po.poNo} — {po.supplierName}</option>
                      ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input value={invDueDate} onChange={(e) => setInvDueDate(e.target.value)} type="date" title="Hạn thanh toán" className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs" />
                  <input value={invNotes} onChange={(e) => setInvNotes(e.target.value)} placeholder="Ghi chú" className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs" />
                </div>
              </div>
              <button type="submit" disabled={pending || suppliers.length === 0} className="mt-3 w-full rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                {pending ? "Đang lưu..." : "Ghi nhận hóa đơn NCC"}
              </button>
            </form>
          )}
          </div>
        </div>
      )}

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-slate-900">Đơn mua hàng PO ({purchaseOrders.length})</h2>
        <SmartGrid
          rows={purchaseOrders}
          columns={poColumns}
          getRowId={(r) => r.id}
          searchText={(r) => `${r.poNo} ${r.supplierName} ${r.projectCode} ${r.materialRequestNo ?? ""} ${r.status} ${r.lines.map((l) => `${l.sku} ${l.itemName}`).join(" ")}`}
          searchPlaceholder="Tìm không dấu: số PO, NCC, dự án, SKU..."
          filters={[
            { id: "status", label: "Tất cả trạng thái", options: Array.from(new Set(purchaseOrders.map((r) => r.status))).map((s) => ({ value: s, label: s })), value: (r) => r.status },
            { id: "supplier", label: "Tất cả NCC", options: Array.from(new Set(purchaseOrders.map((r) => r.supplierName))).map((s) => ({ value: s, label: s })), value: (r) => r.supplierName },
          ]}
          groups={[
            { id: "status", label: "Trạng thái" },
            { id: "supplierName", label: "Nhà cung cấp" },
            { id: "projectCode", label: "Dự án" },
          ]}
          exportFileName="ERPIRR-Don-mua-hang-PO"
          viewModule="PROCUREMENT_PO"
          emptyText="Chưa có đơn mua hàng."
          footerSummary={(filtered) => (
            <span>
              {filtered.length} đơn · Tổng giá trị:{" "}
              <strong className="text-slate-900">{formatCompactVnd(filtered.reduce((s, r) => s + r.totalAmount, 0))}</strong>
            </span>
          )}
          rowActions={(r) => {
            const canRecv = canReceive && r.status !== "RECEIVED" && r.status !== "CLOSED";
            const canDel = canCreatePo && (r.status === "DRAFT" || r.status === "SENT");
            if (!canRecv && !canDel) return null;
            return (
              <>
                {canRecv && (
                  <InlineActionButton
                    action={receivePurchaseOrderAction}
                    fields={{ poId: r.id, warehouseId: poWarehouseId }}
                    label="Nhập kho đủ"
                  />
                )}
                {canDel && (
                  <ActionButton
                    action={deletePurchaseOrderAction}
                    fields={{ id: r.id }}
                    label="Xoá"
                    confirmText={`Xoá PO ${r.poNo}? Chỉ xoá được PO chưa nhập kho và chưa có hóa đơn.`}
                    className="rounded-full border border-rose-200 bg-white px-2 py-0.5 text-[11px] font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                  />
                )}
              </>
            );
          }}
          renderDrawerTitle={(r) => (
            <div>
              <p className="font-mono text-[11px] font-bold text-emerald-700">{r.poNo}</p>
              <h2 className="text-base font-bold text-slate-900">{r.supplierName}</h2>
              <p className="text-xs text-slate-500">
                {r.projectCode !== "—" ? `Dự án ${r.projectCode}` : "Kho chung"}
                {r.materialRequestNo ? ` · MR ${r.materialRequestNo}` : ""}
              </p>
            </div>
          )}
          renderDrawer={(r) => (
            <div className="space-y-4 text-xs">
              <div className="flex items-center justify-between">
                <StatusBadge value={r.status} />
                <span className="text-sm font-bold text-slate-900">{formatVnd(r.totalAmount)}</span>
              </div>
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                    <tr className="border-b border-slate-200">
                      <th className="px-3 py-2 text-left">Vật tư</th>
                      <th className="px-3 py-2 text-right">SL</th>
                      <th className="px-3 py-2 text-right">Đơn giá</th>
                      <th className="px-3 py-2 text-right">Đã nhận</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.lines.map((l, idx) => (
                      <tr key={`${l.sku}-${idx}`} className="border-b border-slate-100 last:border-b-0">
                        <td className="px-3 py-2">
                          <span className="font-mono text-[10px] font-bold text-emerald-700">{l.sku}</span>
                          <p className="text-slate-700">{l.itemName}</p>
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatNumber(l.qty)} {l.uom}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatVnd(l.unitPrice)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatNumber(l.receivedBaseQty)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-slate-500">
                Ngày dự kiến giao: {formatDateVN(r.expectedDeliveryDate)} · Tạo lúc {formatDateVN(r.createdAt)}
              </p>
              {canReceive && r.status !== "RECEIVED" && r.status !== "CLOSED" && (
                <>
                  <p className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-[11px] text-sky-800">
                    Nút “Nhập kho đủ” trên dòng PO nhập toàn bộ số còn lại vào kho đang chọn (
                    {warehouses.find((w) => w.id === poWarehouseId)?.code ?? "—"}). Hoặc nhập từng phần bên dưới.
                  </p>
                  <ReceivePartialForm po={r} warehouseId={poWarehouseId} />
                </>
              )}
            </div>
          )}
        />
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-slate-900">
          Công nợ nhà cung cấp ({supplierInvoices.length} hóa đơn)
        </h2>
        <SmartGrid
          rows={supplierInvoices}
          columns={invoiceColumns}
          getRowId={(r) => r.id}
          searchText={(r) => `${r.invoiceNo} ${r.supplierName} ${r.projectCode} ${r.poNo ?? ""} ${r.status} ${r.notes ?? ""}`}
          searchPlaceholder="Tìm không dấu: số hóa đơn, NCC, dự án, PO..."
          filters={[
            { id: "status", label: "Tất cả trạng thái", options: [{ value: "UNPAID", label: "Chưa thanh toán" }, { value: "PARTIAL_PAID", label: "Thanh toán một phần" }, { value: "PAID", label: "Đã thanh toán" }], value: (r) => r.status },
            { id: "supplier", label: "Tất cả NCC", options: Array.from(new Set(supplierInvoices.map((r) => r.supplierName))).map((s) => ({ value: s, label: s })), value: (r) => r.supplierName },
          ]}
          groups={[
            { id: "status", label: "Trạng thái" },
            { id: "supplierName", label: "Nhà cung cấp" },
          ]}
          exportFileName="ERPIRR-Cong-no-NCC"
          viewModule="PROCUREMENT_INVOICES"
          emptyText="Chưa có hóa đơn / công nợ NCC."
          footerSummary={(filtered) => {
            const debt = filtered.reduce((s, r) => s + Math.max(0, r.outstanding), 0);
            return (
              <>
                <span>{filtered.length} hóa đơn</span>
                <span>
                  Tổng còn nợ NCC:{" "}
                  <strong className={debt > 0 ? "text-rose-600" : "text-emerald-700"}>{formatCompactVnd(debt)}</strong>
                </span>
              </>
            );
          }}
          rowActions={(r) => {
            const canPay = canPayInvoice && r.outstanding > 0.009;
            const canEdit = canCreateInvoice && r.paidAmount <= 0.009;
            if (!canPay && !canEdit) return null;
            return (
              <>
                {canPay && (
                  <EditModalButton
                    title={`Thanh toán hóa đơn ${r.invoiceNo}`}
                    description={`${r.supplierName} · Còn nợ ${formatVnd(r.outstanding)}`}
                    action={paySupplierInvoiceAction}
                    hiddenFields={{ invoiceId: r.id }}
                    fields={[
                      {
                        name: "amount",
                        label: "Số tiền thanh toán (VNĐ) *",
                        type: "number",
                        min: 1,
                        defaultValue: r.outstanding,
                        required: true,
                        fullWidth: true,
                        help: `Có thể trả một phần — tối đa ${formatVnd(r.outstanding)}.`,
                      },
                    ]}
                    triggerLabel="Thanh toán"
                    triggerClassName="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                    submitLabel="Xác nhận thanh toán"
                    showIcon={false}
                  />
                )}
                {canEdit && (
                  <EditModalButton
                    title={`Sửa hóa đơn NCC ${r.invoiceNo}`}
                    description={`${r.supplierName}${r.poNo ? ` · PO ${r.poNo}` : ""}`}
                    action={updateSupplierInvoiceAction}
                    hiddenFields={{ id: r.id }}
                    fields={[
                      { name: "invoiceNo", label: "Số hóa đơn *", defaultValue: r.invoiceNo, required: true },
                      { name: "amount", label: "Tổng giá trị hóa đơn gồm VAT (VNĐ) *", type: "number", min: 0, defaultValue: r.amount, required: true },
                      {
                        name: "vatRate",
                        label: "Thuế suất GTGT (%)",
                        type: "select",
                        defaultValue: String(Math.round(r.vatRate * 100)),
                        options: [
                          { value: "0", label: "0%" },
                          { value: "5", label: "5%" },
                          { value: "8", label: "8%" },
                          { value: "10", label: "10%" },
                        ],
                      },
                      { name: "dueDate", label: "Hạn thanh toán", type: "date", defaultValue: r.dueDate ? r.dueDate.slice(0, 10) : "" },
                      { name: "notes", label: "Ghi chú", type: "textarea", defaultValue: r.notes ?? "", fullWidth: true },
                    ]}
                    deleteAction={canPayInvoice ? deleteSupplierInvoiceAction : undefined}
                    deleteConfirmText={`Xoá hóa đơn NCC ${r.invoiceNo} (${formatVnd(r.amount)})?`}
                  />
                )}
              </>
            );
          }}
          renderDrawerTitle={(r) => (
            <div>
              <p className="font-mono text-[11px] font-bold text-emerald-700">{r.invoiceNo}</p>
              <h2 className="text-base font-bold text-slate-900">{r.supplierName}</h2>
              <p className="text-xs text-slate-500">
                {r.projectCode !== "—" ? `Dự án ${r.projectCode}` : "Không gắn dự án"}
                {r.poNo ? ` · PO ${r.poNo}` : ""}
              </p>
            </div>
          )}
          renderDrawer={(r) => (
            <dl className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 text-xs">
              <div>
                <dt className="text-slate-500">Giá trị hóa đơn</dt>
                <dd className="text-sm font-bold text-slate-900">{formatVnd(r.amount)}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Trạng thái</dt>
                <dd className="mt-0.5"><StatusBadge value={r.status} /></dd>
              </div>
              <div>
                <dt className="text-slate-500">Đã thanh toán</dt>
                <dd className="font-medium text-emerald-700">{formatVnd(r.paidAmount)}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Còn nợ NCC</dt>
                <dd className={`font-bold ${r.outstanding > 0.009 ? "text-rose-600" : "text-emerald-700"}`}>
                  {formatVnd(r.outstanding)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Hạn thanh toán</dt>
                <dd className="font-medium text-slate-800">{formatDateVN(r.dueDate)}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Thuế GTGT ({Math.round(r.vatRate * 100)}%)</dt>
                <dd className="font-medium text-slate-800">{formatVnd(r.vatAmount)}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Ghi chú</dt>
                <dd className="font-medium text-slate-800">{r.notes || "—"}</dd>
              </div>
              <div className="col-span-2 space-y-2 rounded-lg border border-slate-200 bg-white p-3">
                <p className="font-semibold text-slate-700">Lịch sử thanh toán ({r.payments.length})</p>
                {r.payments.length === 0 && (
                  <p className="text-slate-500">Chưa có phiếu thanh toán nào.</p>
                )}
                {r.payments.map((p) => (
                  <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-100 bg-slate-50 px-2.5 py-1.5">
                    <span className="text-slate-700">
                      <strong className="font-mono">{p.paymentNo}</strong> · {formatVnd(p.amount)} · {formatDateVN(p.paidAt)} · {p.createdBy}
                    </span>
                    {canPayInvoice && (
                      <ActionButton
                        action={voidSupplierPaymentAction}
                        fields={{ id: p.id }}
                        label="Huỷ phiếu"
                        confirmText={`Huỷ phiếu thanh toán ${p.paymentNo} (${formatVnd(p.amount)})? Công nợ hóa đơn ${r.invoiceNo} sẽ tăng lại tương ứng và dòng tiền chi dự án sẽ bị xoá.`}
                        className="rounded-full border border-rose-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-rose-600 hover:bg-rose-50"
                      />
                    )}
                  </div>
                ))}
              </div>
            </dl>
          )}
        />
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-slate-900">Yêu cầu vật tư MR ({materialRequests.length})</h2>
        <SmartGrid
          rows={materialRequests}
          columns={mrColumns}
          getRowId={(r) => r.id}
          searchText={(r) => `${r.mrNo} ${r.projectCode} ${r.projectName} ${r.requestedBy} ${MR_TYPE_LABELS[r.requestType] ?? r.requestType} ${r.lines.map((l) => `${l.sku} ${l.name}`).join(" ")}`}
          searchPlaceholder="Tìm không dấu: số MR, dự án, người yêu cầu, vật tư..."
          filters={[
            { id: "status", label: "Tất cả trạng thái", options: Array.from(new Set(materialRequests.map((r) => r.status))).map((s) => ({ value: s, label: s })), value: (r) => r.status },
            { id: "project", label: "Tất cả dự án", options: Array.from(new Set(materialRequests.map((r) => r.projectCode))).map((c) => ({ value: c, label: c })), value: (r) => r.projectCode },
          ]}
          groups={[
            { id: "status", label: "Trạng thái" },
            { id: "projectCode", label: "Dự án" },
          ]}
          exportFileName="ERPIRR-Yeu-cau-vat-tu-MR"
          viewModule="PROCUREMENT_MR"
          emptyText="Chưa có yêu cầu vật tư."
          rowActions={
            canCreateMr
              ? (r) =>
                  r.poNos.length === 0 ? (
                    <ActionButton
                      action={deleteMaterialRequestAction}
                      fields={{ id: r.id }}
                      label="Xoá"
                      confirmText={`Xoá yêu cầu vật tư ${r.mrNo}?`}
                      className="rounded-full border border-rose-200 bg-white px-2 py-0.5 text-[11px] font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                    />
                  ) : null
              : undefined
          }
          footerSummary={(filtered) => (
            <span>
              {filtered.length} yêu cầu · Vượt định mức BOQ:{" "}
              <strong className={filtered.some((r) => r.overBoqFlag) ? "text-rose-600" : "text-slate-700"}>
                {filtered.filter((r) => r.overBoqFlag).length}
              </strong>
            </span>
          )}
          renderDrawerTitle={(r) => (
            <div>
              <p className="font-mono text-[11px] font-bold text-emerald-700">{r.mrNo}</p>
              <h2 className="text-base font-bold text-slate-900">{r.projectCode} — {r.projectName}</h2>
              <p className="text-xs text-slate-500">{r.requestedBy} · {formatDateVN(r.createdAt)}</p>
            </div>
          )}
          renderDrawer={(r) => (
            <div className="space-y-4 text-xs">
              <div className="flex items-center gap-2">
                <StatusBadge value={r.status} />
                <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-600">{MR_TYPE_LABELS[r.requestType] ?? r.requestType}</span>
                {r.overBoqFlag && <span className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">Vượt định mức BOQ</span>}
              </div>
              <table className="w-full rounded-xl border border-slate-200 text-xs">
                <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                  <tr className="border-b border-slate-200">
                    <th className="px-3 py-2 text-left">Vật tư</th>
                    <th className="px-3 py-2 text-right">Yêu cầu</th>
                    <th className="px-3 py-2 text-right">Còn định mức</th>
                  </tr>
                </thead>
                <tbody>
                  {r.lines.map((l, idx) => (
                    <tr key={`${l.sku}-${idx}`} className="border-b border-slate-100 last:border-b-0">
                      <td className="px-3 py-2">
                        <Link
                          href={`/warehouse?tab=catalog&q=${encodeURIComponent(l.sku)}`}
                          className="font-mono text-[10px] font-bold text-emerald-700 hover:underline"
                        >
                          {l.sku}
                        </Link>
                        <p className="text-slate-700">{l.name}</p>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatNumber(l.qty)} {l.uom}</td>
                      <td className={`px-3 py-2 text-right tabular-nums ${l.qty > l.boqAllowedBaseQty + 0.0001 ? "font-semibold text-rose-600" : "text-emerald-700"}`}>
                        {formatNumber(l.boqAllowedBaseQty)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {r.poNos.length > 0 && (
                <p className="text-slate-600">PO liên kết: <strong className="font-mono text-emerald-700">{r.poNos.join(", ")}</strong></p>
              )}
            </div>
          )}
        />
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <h2 className="text-sm font-bold text-slate-900">Nhà cung cấp ({suppliers.length})</h2>
        <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {suppliers.map((s) => (
            <div key={s.id} className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs">
              <div className="flex items-start justify-between gap-2">
                <p className="font-mono text-[11px] font-bold text-emerald-700">{s.code}</p>
                {canManageSupplier && (
                  <EditModalButton
                    title={`Sửa nhà cung cấp ${s.code}`}
                    action={updateSupplierAction}
                    hiddenFields={{ id: s.id }}
                    fields={[
                      { name: "name", label: "Tên nhà cung cấp *", defaultValue: s.name, required: true, fullWidth: true },
                      { name: "brandSpecialty", label: "Thương hiệu / Chuyên ngành", defaultValue: s.brandSpecialty ?? "" },
                      { name: "phone", label: "Số điện thoại", defaultValue: s.phone ?? "" },
                      { name: "paymentTerms", label: "Điều khoản thanh toán", defaultValue: s.paymentTerms ?? "", fullWidth: true },
                      { name: "leadTimeDays", label: "Thời gian giao hàng TB (ngày)", type: "number", min: 0, max: 365, defaultValue: s.leadTimeDays },
                    ]}
                    deleteAction={deleteSupplierAction}
                    deleteConfirmText={`Xoá nhà cung cấp ${s.code} — ${s.name}?`}
                  />
                )}
              </div>
              <p className="font-semibold text-slate-900">{s.name}</p>
              <p className="mt-0.5 text-slate-500">
                {s.brandSpecialty || "—"} · {s.phone || "Chưa có SĐT"}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {s.paymentTerms || "Chưa có điều khoản TT"} · Giao TB {s.leadTimeDays} ngày
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
