"use client";

import { useMemo, useState, useTransition } from "react";
import { PackagePlus } from "lucide-react";
import { createStockMovementAction } from "@/app/actions";
import { formatNumber } from "@/lib/format";

interface ItemOption {
  id: string;
  sku: string;
  name: string;
  itemType: string;
  baseUom: string;
  uomConversions: Array<{ uomName: string; factorToBase: number }>;
}

interface AllowanceOption {
  projectId: string;
  itemId: string;
  sku: string;
  name: string;
  baseUom: string;
  allowedBaseQty: number;
  issuedBaseQty: number;
  returnedBaseQty: number;
  remainingBaseQty: number;
}

interface StockMovementFormProps {
  projects: Array<{ id: string; code: string; name: string }>;
  warehouses: Array<{ id: string; code: string; name: string; warehouseType: string }>;
  items: ItemOption[];
  boqAllowances: AllowanceOption[];
  canOverrideBoq: boolean;
}

const MOVEMENT_LABELS: Record<string, string> = {
  ISSUE_PROJECT: "Xuất kho ra Công trình",
  RETURN_PROJECT: "Thu hồi Vật tư Dư về Kho",
  GRN_PO: "Nhập kho (GRN / NCC)",
  TRANSFER: "Điều chuyển giữa các kho",
  PROJECT_TO_PROJECT: "Chuyển thẳng dự án cũ → dự án mới",
};

export function StockMovementForm({
  projects,
  warehouses,
  items,
  boqAllowances,
  canOverrideBoq,
}: StockMovementFormProps) {
  const [movementType, setMovementType] = useState("ISSUE_PROJECT");
  const [projectId, setProjectId] = useState(projects[0]?.id ?? "");
  const [fromProjectId, setFromProjectId] = useState(projects[1]?.id ?? "");
  const [warehouseId, setWarehouseId] = useState(warehouses[0]?.id ?? "");
  const [toWarehouseId, setToWarehouseId] = useState(
    warehouses[1]?.id ?? warehouses[0]?.id ?? ""
  );
  const [selectedItemId, setSelectedItemId] = useState(items[0]?.id ?? "");
  const [selectedUomKey, setSelectedUomKey] = useState("BASE");
  const [quantity, setQuantity] = useState("1");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const selectedItem = items.find((i) => i.id === selectedItemId);

  const uomOptions = selectedItem
    ? [
        {
          key: "BASE",
          label: `${selectedItem.baseUom} (Đơn vị gốc ×1)`,
          uomName: selectedItem.baseUom,
          factor: 1,
        },
        ...selectedItem.uomConversions.map((c) => ({
          key: c.uomName,
          label: `${c.uomName} (×${c.factorToBase} ${selectedItem.baseUom})`,
          uomName: c.uomName,
          factor: c.factorToBase,
        })),
      ]
    : [];

  const activeUom =
    uomOptions.find((u) => u.key === selectedUomKey) ?? uomOptions[0];

  const needsProject =
    movementType === "ISSUE_PROJECT" ||
    movementType === "RETURN_PROJECT" ||
    movementType === "PROJECT_TO_PROJECT";
  const allowance = useMemo(() => {
    if (movementType !== "ISSUE_PROJECT") return null;
    return boqAllowances.find(
      (a) => a.projectId === projectId && a.itemId === selectedItemId
    );
  }, [boqAllowances, movementType, projectId, selectedItemId]);

  const baseQty = Number(quantity || 0) * (activeUom?.factor ?? 1);
  const isOverBoq = Boolean(
    allowance && movementType === "ISSUE_PROJECT" && baseQty > allowance.remainingBaseQty + 0.0001
  );

  function handleSubmit(formData: FormData) {
    setError(null);
    setSuccess(null);
    startTransition(async () => {
      const res = await createStockMovementAction(formData);
      if (!res.ok) {
        setError(res.error ?? "Không thể lập phiếu kho");
      } else {
        setSuccess(
          "Đã ghi nhận phiếu kho, cập nhật tồn kho & chi phí dự án!"
        );
      }
    });
  }

  const warehouseLabel =
    movementType === "ISSUE_PROJECT" || movementType === "TRANSFER"
      ? "Kho xuất *"
      : movementType === "PROJECT_TO_PROJECT"
        ? "Kho trung chuyển *"
        : "Kho nhận *";

  return (
    <form
      action={handleSubmit}
      className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
    >
      <div className="mb-4 flex items-center gap-2">
        <PackagePlus className="h-5 w-5 text-emerald-600" />
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Xuất kho Công trình / Nhập kho / Điều chuyển / Thu hồi
          </h2>
          <p className="text-xs text-slate-500">
            Hỗ trợ xuất theo Cuộn (tự quy đổi ra mét), xuất Bộ Kit (tự rã linh kiện) và cảnh báo/chặn vượt định mức BOQ.
          </p>
        </div>
      </div>

      {error && (
        <div className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}
      {success && (
        <div className="mb-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
          {success}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Loại phiếu *
          </label>
          <select
            name="movementType"
            value={movementType}
            onChange={(e) => setMovementType(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            {Object.entries(MOVEMENT_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>

        {movementType === "PROJECT_TO_PROJECT" && (
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Dự án nguồn (trừ chi phí cũ) *
            </label>
            <select
              name="fromProjectId"
              value={fromProjectId}
              onChange={(e) => setFromProjectId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} — {p.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            {movementType === "PROJECT_TO_PROJECT" ? "Dự án đích (nhận chi phí) *" : `Dự án ${needsProject ? "*" : "(tùy chọn)"}`}
          </label>
          <select
            name="projectId"
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            {!needsProject && <option value="">— Kho chung / Không gắn dự án —</option>}
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} — {p.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            {warehouseLabel}
          </label>
          <select
            name="warehouseId"
            value={warehouseId}
            onChange={(e) => setWarehouseId(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {w.code} — {w.name}
              </option>
            ))}
          </select>
        </div>

        {movementType === "TRANSFER" ? (
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Kho nhận điều chuyển *
            </label>
            <select
              name="toWarehouseId"
              value={toWarehouseId}
              onChange={(e) => setToWarehouseId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.code} — {w.name}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Vật tư / Bộ Kit *
            </label>
            <select
              name="itemId"
              value={selectedItemId}
              onChange={(e) => {
                setSelectedItemId(e.target.value);
                setSelectedUomKey("BASE");
              }}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {items.map((it) => (
                <option key={it.id} value={it.id}>
                  {it.sku} — {it.name} {it.itemType === "KIT" ? "[KIT]" : ""}
                </option>
              ))}
            </select>
          </div>
        )}

        {movementType === "TRANSFER" && (
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Vật tư / Bộ Kit *
            </label>
            <select
              name="itemId"
              value={selectedItemId}
              onChange={(e) => {
                setSelectedItemId(e.target.value);
                setSelectedUomKey("BASE");
              }}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {items.map((it) => (
                <option key={it.id} value={it.id}>
                  {it.sku} — {it.name} {it.itemType === "KIT" ? "[KIT]" : ""}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Đơn vị thao tác *
          </label>
          <select
            value={activeUom?.key ?? "BASE"}
            onChange={(e) => setSelectedUomKey(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            {uomOptions.map((u) => (
              <option key={u.key} value={u.key}>
                {u.label}
              </option>
            ))}
          </select>
          <input type="hidden" name="inputUom" value={activeUom?.uomName ?? "pcs"} />
          <input type="hidden" name="factorToBase" value={activeUom?.factor ?? 1} />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Số lượng *
          </label>
          <input
            name="inputQty"
            type="number"
            step="any"
            min="0.1"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            required
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Số lô (Lot)
          </label>
          <input
            name="lotNo"
            placeholder="VD: LOT-2026-12"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Serial (nếu vật tư theo dõi serial)
          </label>
          <input
            name="serialList"
            placeholder="SN001, SN002, ..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Ghi chú
          </label>
          <input
            name="notes"
            placeholder="VD: Nhập NCC / Thu hồi 25m ống HDPE dư..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
      </div>

      {allowance && (
        <div
          className={`mt-3 rounded-lg border px-3 py-2 text-xs ${
            isOverBoq
              ? "border-amber-300 bg-amber-50 text-amber-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          <span className="font-semibold">Định mức BOQ:</span> {allowance.sku} — cấp{" "}
          {formatNumber(allowance.allowedBaseQty)} {allowance.baseUom}, đã xuất{" "}
          {formatNumber(allowance.issuedBaseQty)}, hoàn{" "}
          {formatNumber(allowance.returnedBaseQty)}, còn lại{" "}
          <strong>{formatNumber(allowance.remainingBaseQty)} {allowance.baseUom}</strong>.
          {isOverBoq && (
            <span className="ml-1 font-semibold">
              ⚠ Vượt định mức {formatNumber(baseQty - allowance.remainingBaseQty)} {allowance.baseUom}!
            </span>
          )}
        </div>
      )}

      {isOverBoq && canOverrideBoq && movementType === "ISSUE_PROJECT" && (
        <label className="mt-2 flex items-center gap-2 text-xs font-medium text-amber-800">
          <input type="checkbox" name="allowOverBoq" className="h-4 w-4" />
          Tôi là Giám đốc — duyệt ghi đè vượt định mức BOQ cho phiếu này
        </label>
      )}

      <div className="mt-4 flex justify-end">
        <button
          type="submit"
          disabled={isPending}
          className="rounded-lg bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
        >
          {isPending ? "Đang ghi sổ kho..." : "Ghi Sổ Kho & Cập nhật Chi phí"}
        </button>
      </div>
    </form>
  );
}
