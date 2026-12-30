import { ActionButton, EditModalButton } from "@/components/edit-modal";
import { ExportTableButton } from "@/components/export-table-button";
import { ItemCreateForm } from "@/components/item-create-form";
import { SectionTabs } from "@/components/section-tabs";
import { StockMovementForm } from "@/components/stock-movement-form";
import { createReservationAction, releaseReservationAction } from "@/app/inventory-actions";
import {
  deleteMaterialReconciliationAction,
  generateMaterialReconciliationAction,
  setMaterialReconciliationStatusAction,
} from "@/app/material-reconciliation-actions";
import { prisma } from "@/lib/db";
import { formatDateVi } from "@/lib/format";
import {
  ItemCatalogManager,
  StockAdjustButton,
  WarehouseManager,
  type ItemCatalogRow,
  type WarehouseManageRow,
} from "@/components/warehouse-manage";
import {
  BoqAllowanceGrid,
  StockMovementGrid,
  WarehouseStockGrid,
  type BoqAllowanceGridRow,
  type StockBalanceRow,
  type StockMovementGridRow,
} from "@/components/warehouse-grids";
import { getSession } from "@/lib/auth";
import { splitBaseQtyToPacks } from "@/lib/domain/irrigation-math";
import { formatCompactVnd, formatNumber } from "@/lib/format";
import { getAccessibleProjectIds } from "@/lib/project-access";
import { getWarehouseWorkspace } from "@/lib/queries/erp-queries";

export const dynamic = "force-dynamic";

const MOVEMENT_LABELS: Record<string, string> = {
  ISSUE_PROJECT: "Xuất công trình",
  RETURN_PROJECT: "Thu hồi về kho",
  GRN_PO: "Nhập kho NCC",
  TRANSFER: "Điều chuyển kho",
  ADJUST: "Kiểm kê / Điều chỉnh tồn",
  PROJECT_TO_PROJECT: "Chuyển trực tiếp dự án cũ → mới",
};

export default async function WarehousePage() {
  const session = await getSession();
  const accessibleProjectIds = session ? await getAccessibleProjectIds(session.user) : null;
  const { items, warehouses, balances, movements, projects, boqAllowances, avgCosts } =
    await getWarehouseWorkspace(accessibleProjectIds);
  const reservationWhere =
    Array.isArray(accessibleProjectIds)
      ? { OR: [{ projectId: { in: accessibleProjectIds } }, { projectId: null }] }
      : {};
  const reservations = await prisma.stockReservation.findMany({
    where: reservationWhere,
    include: {
      item: { select: { sku: true, name: true, baseUom: true } },
      warehouse: { select: { code: true, name: true } },
      project: { select: { code: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  const serialRows = await prisma.itemSerial.findMany({
    where: Array.isArray(accessibleProjectIds)
      ? { OR: [{ projectId: { in: accessibleProjectIds } }, { projectId: null }] }
      : {},
    include: {
      item: { select: { sku: true, name: true, baseUom: true } },
      warehouse: { select: { code: true } },
      project: { select: { code: true } },
      movement: { select: { docNo: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  const materialReconciliations = await prisma.materialReconciliation.findMany({
    where: Array.isArray(accessibleProjectIds)
      ? { projectId: { in: accessibleProjectIds } }
      : {},
    include: { project: { select: { code: true, name: true } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  const role = session?.user.role ?? "";
  const canOverrideBoq = role === "DIRECTOR";
  const canManageWarehouse = role === "DIRECTOR" || role === "WAREHOUSE";
  const canEditItem = role === "DIRECTOR" || role === "WAREHOUSE" || role === "DESIGN";
  const canDeleteItem = role === "DIRECTOR" || role === "WAREHOUSE";

  const warehouseRows: WarehouseManageRow[] = warehouses.map((w) => ({
    id: w.id,
    code: w.code,
    name: w.name,
    warehouseType: w.warehouseType,
    projectId: w.projectId,
  }));
  const itemCatalogRows: ItemCatalogRow[] = items.map((it) => ({
    id: it.id,
    sku: it.sku,
    name: it.name,
    category: it.category,
    brand: it.brand,
    baseUom: it.baseUom,
    itemType: it.itemType,
    standardCost: it.standardCost,
    listPrice: it.listPrice,
    minStock: it.minStock,
    maxStock: it.maxStock,
    packUomName: it.uomConversions[0]?.uomName ?? null,
    packFactorToBase: it.uomConversions[0]?.factorToBase ?? null,
  }));

  const onHandByItem = new Map<string, number>();
  for (const b of balances) {
    onHandByItem.set(b.itemId, (onHandByItem.get(b.itemId) ?? 0) + b.onHandBaseQty);
  }
  const lowStockRows = items
    .filter((it) => it.minStock > 0 && (onHandByItem.get(it.id) ?? 0) < it.minStock)
    .map((it) => ({
      id: it.id,
      sku: it.sku,
      name: it.name,
      baseUom: it.baseUom,
      onHand: onHandByItem.get(it.id) ?? 0,
      minStock: it.minStock,
      maxStock: it.maxStock,
    }));
  const overStockRows = items
    .filter((it) => it.maxStock > 0 && (onHandByItem.get(it.id) ?? 0) > it.maxStock)
    .map((it) => ({
      id: it.id,
      sku: it.sku,
      name: it.name,
      baseUom: it.baseUom,
      onHand: onHandByItem.get(it.id) ?? 0,
      minStock: it.minStock,
      maxStock: it.maxStock,
    }));

  const itemById = new Map(items.map((i) => [i.id, i]));
  const projectById = new Map(projects.map((p) => [p.id, p]));

  const stockRows: StockBalanceRow[] = balances.map((b) => {
    const meta = itemById.get(b.itemId);
    const conv = meta?.uomConversions[0];
    const packInfo = conv
      ? (() => {
          const pack = splitBaseQtyToPacks(b.onHandBaseQty, conv.factorToBase);
          return `${pack.fullPacks} × ${conv.uomName} + ${formatNumber(pack.remainderBaseQty)} ${b.item.baseUom} lẻ`;
        })()
      : "—";
    const unitCost = avgCosts.get(b.itemId) ?? meta?.standardCost ?? 0;
    return {
      id: b.id,
      warehouseCode: b.warehouse.code,
      warehouseName: b.warehouse.name,
      sku: b.item.sku,
      itemName: b.item.name,
      category: b.item.category,
      itemType: b.item.itemType,
      baseUom: b.item.baseUom,
      onHandBaseQty: b.onHandBaseQty,
      reservedBaseQty: b.reservedBaseQty,
      packInfo,
      unitCost,
      stockValue: b.onHandBaseQty * unitCost,
    };
  });
  const totalStockValue = stockRows.reduce((sum, row) => sum + row.stockValue, 0);

  const boqRows: BoqAllowanceGridRow[] = boqAllowances.map((a) => {
    const over = a.remainingBaseQty < 0;
    const near = !over && a.allowedBaseQty > 0 && a.remainingBaseQty / a.allowedBaseQty <= 0.1;
    const project = projectById.get(a.projectId);
    const utilPct = a.allowedBaseQty > 0 ? Math.round((a.issuedBaseQty / a.allowedBaseQty) * 1000) / 10 : 0;
    return {
      id: `${a.projectId}-${a.itemId}`,
      projectCode: project?.code ?? "—",
      projectName: project?.name ?? "",
      sku: a.sku,
      name: a.name,
      baseUom: a.baseUom,
      allowedBaseQty: a.allowedBaseQty,
      issuedBaseQty: a.issuedBaseQty,
      returnedBaseQty: a.returnedBaseQty,
      remainingBaseQty: a.remainingBaseQty,
      status: over ? "OVER" : near ? "NEAR" : "OK",
      utilPct,
    };
  });

  const movementRows: StockMovementGridRow[] = movements.map((m) => ({
    id: m.id,
    docNo: m.docNo,
    movementType: m.movementType,
    movementLabel: MOVEMENT_LABELS[m.movementType] ?? m.movementType,
    projectCode: m.project?.code ?? "Kho chung",
    warehouseRoute:
      [m.fromWarehouse?.code, m.toWarehouse?.code].filter(Boolean).join(" → ") || "—",
    postedAt: m.postedAt.toISOString(),
    totalCost: m.lines.reduce((s, l) => s + l.totalCost, 0),
    lineCount: m.lines.length,
    overBoqApprovedBy: m.overBoqApprovedBy,
    notes: m.notes,
    createdBy: m.createdBy,
    lines: m.lines.map((l) => ({
      sku: l.item.sku,
      itemName: l.item.name,
      inputQty: l.inputQty,
      inputUom: l.inputUom,
      baseQty: l.baseQty,
      totalCost: l.totalCost,
      lotNo: l.lotNo,
      serialListJson: l.serialListJson,
    })),
  }));

  const kitItems = items.filter((i) => i.kitComponents.length > 0 || i.substitutes.length > 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Kho Vật tư, Quy đổi Cuộn/Mét &amp; Bộ Kit BOM
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          {stockRows.length} dòng tồn · {items.length} vật tư · {warehouses.length} kho · Tổng giá trị tồn{" "}
          <strong className="text-slate-700">{formatCompactVnd(totalStockValue)}</strong>
        </p>
      </div>

      {lowStockRows.length > 0 && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
          <p className="font-bold">⚠ Cảnh báo tồn dưới mức tối thiểu ({lowStockRows.length} vật tư)</p>
          <ul className="mt-1.5 grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
            {lowStockRows.slice(0, 9).map((r) => (
              <li key={r.id} className="rounded-lg border border-rose-200 bg-white/70 px-2.5 py-1.5">
                <span className="font-mono font-bold">{r.sku}</span> — {r.name}: còn{" "}
                <strong>{formatNumber(r.onHand)} {r.baseUom}</strong> / min {formatNumber(r.minStock)} {r.baseUom}
              </li>
            ))}
          </ul>
        </div>
      )}

      <SectionTabs
        tabs={[
          {
            id: "alerts",
            label: `Giữ chỗ & Cảnh báo (${reservations.filter((r) => r.status === "ACTIVE").length})`,
            content: (
              <div className="space-y-4">
                <div className="grid gap-4 lg:grid-cols-2">
                  <section className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <div>
                        <h2 className="text-sm font-semibold text-slate-900">Giữ chỗ tồn kho ({reservations.filter((r) => r.status === "ACTIVE").length} đang hiệu lực)</h2>
                        <p className="text-[11px] text-slate-500">Giữ chỗ làm giảm tồn khả dụng (onHand − reserved) cho xuất kho/giữ chỗ khác.</p>
                      </div>
                      {canManageWarehouse && (
                        <EditModalButton
                          title="Giữ chỗ tồn kho"
                          action={createReservationAction}
                          fields={[
                            {
                              name: "itemId",
                              label: "Vật tư *",
                              type: "select",
                              options: items.map((it) => ({ value: it.id, label: `${it.sku} — ${it.name}` })),
                              required: true,
                              fullWidth: true,
                            },
                            {
                              name: "warehouseId",
                              label: "Kho *",
                              type: "select",
                              options: warehouses.map((w) => ({ value: w.id, label: `${w.code} — ${w.name}` })),
                              required: true,
                              fullWidth: true,
                            },
                            {
                              name: "projectId",
                              label: "Dự án (nếu giữ cho dự án)",
                              type: "select",
                              options: [
                                { value: "", label: "Không gắn dự án" },
                                ...projects.map((p) => ({ value: p.id, label: `${p.code} — ${p.name}` })),
                              ],
                              fullWidth: true,
                            },
                            { name: "qty", label: "Số lượng giữ (đơn vị gốc) *", type: "number", min: 0.0001, step: "any", required: true },
                            { name: "note", label: "Ghi chú", fullWidth: true },
                          ]}
                          triggerLabel="+ Giữ chỗ"
                          triggerClassName="rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800"
                          submitLabel="Giữ chỗ"
                          showIcon={false}
                        />
                      )}
                    </div>
                    <div className="overflow-x-auto rounded-lg border border-slate-200">
                      <table className="w-full min-w-[560px] text-left text-xs">
                        <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                          <tr>
                            <th className="px-2.5 py-2">Số phiếu</th>
                            <th className="px-2.5 py-2">Vật tư</th>
                            <th className="px-2.5 py-2">Kho / Dự án</th>
                            <th className="px-2.5 py-2 text-right">SL</th>
                            <th className="px-2.5 py-2">Trạng thái</th>
                            <th className="px-2.5 py-2 text-right">Thao tác</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {reservations.length === 0 && (
                            <tr><td colSpan={6} className="px-3 py-5 text-center text-slate-500">Chưa có phiếu giữ chỗ nào.</td></tr>
                          )}
                          {reservations.map((r) => (
                            <tr key={r.id}>
                              <td className="px-2.5 py-2 font-mono font-semibold text-slate-800">{r.reservationNo}</td>
                              <td className="px-2.5 py-2">
                                <span className="font-mono text-[10px] font-bold text-emerald-700">{r.item.sku}</span> {r.item.name}
                              </td>
                              <td className="px-2.5 py-2 text-slate-600">
                                {r.warehouse.code}{r.project ? ` · ${r.project.code}` : ""}
                                <p className="text-[10px] text-slate-400">{formatDateVi(r.createdAt)} · {r.createdBy}</p>
                              </td>
                              <td className="px-2.5 py-2 text-right tabular-nums">{formatNumber(r.qty)} {r.item.baseUom}</td>
                              <td className="px-2.5 py-2">
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                                    r.status === "ACTIVE"
                                      ? "border-amber-200 bg-amber-50 text-amber-700"
                                      : r.status === "RELEASED"
                                        ? "border-slate-200 bg-slate-50 text-slate-600"
                                        : "border-emerald-200 bg-emerald-50 text-emerald-700"
                                  }`}
                                >
                                  {r.status === "ACTIVE" ? "Đang giữ" : r.status === "RELEASED" ? "Đã giải phóng" : "Đã xuất"}
                                </span>
                              </td>
                              <td className="px-2.5 py-2 text-right">
                                {r.status === "ACTIVE" && canManageWarehouse && (
                                  <ActionButton
                                    action={releaseReservationAction}
                                    fields={{ id: r.id }}
                                    label="Giải phóng"
                                    confirmText={`Giải phóng giữ chỗ ${r.reservationNo} (${r.qty} ${r.item.baseUom})?`}
                                    className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                                  />
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  <section className="rounded-xl border border-slate-200 bg-white p-4">
                    <h2 className="mb-2 text-sm font-semibold text-slate-900">Cảnh báo tồn kho (Min / Max)</h2>
                    <div className="space-y-2 text-xs">
                      <div>
                        <p className="mb-1 font-semibold text-rose-700">Dưới mức tối thiểu ({lowStockRows.length})</p>
                        {lowStockRows.length === 0 ? (
                          <p className="text-slate-500">Không có vật tư nào dưới min.</p>
                        ) : (
                          <ul className="space-y-1">
                            {lowStockRows.map((r) => (
                              <li key={r.id} className="rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-rose-800">
                                <span className="font-mono font-bold">{r.sku}</span> {r.name}: còn {formatNumber(r.onHand)} {r.baseUom} / min {formatNumber(r.minStock)}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                      <div>
                        <p className="mb-1 font-semibold text-amber-700">Vượt mức tối đa ({overStockRows.length})</p>
                        {overStockRows.length === 0 ? (
                          <p className="text-slate-500">Không có vật tư nào vượt max.</p>
                        ) : (
                          <ul className="space-y-1">
                            {overStockRows.map((r) => (
                              <li key={r.id} className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-amber-800">
                                <span className="font-mono font-bold">{r.sku}</span> {r.name}: còn {formatNumber(r.onHand)} {r.baseUom} / max {formatNumber(r.maxStock)}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500">Cấu hình min/max trong tab “Danh mục &amp; Kho” → nút Sửa vật tư. Khi xuất kho làm tồn dưới min, hệ thống tự gửi thông báo cho Giám đốc &amp; Thủ kho.</p>
                    </div>
                  </section>
                </div>
              </div>
            ),
          },
          {
            id: "stock",
            label: `Tồn kho (${stockRows.length})`,
            content: (
              <section className="space-y-3">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      Tồn kho Tức thời (Quy đổi Cuộn ↔ Mét)
                    </h2>
                    <p className="text-xs text-slate-500">
                      Bấm dòng để xem chi tiết · dùng “Kiểm kê” khi cần chốt tồn thực tế.
                    </p>
                  </div>
                  {canManageWarehouse && (
                    <StockAdjustButton
                      warehouses={warehouses.map((w) => ({ id: w.id, code: w.code, name: w.name }))}
                      items={items.map((i) => ({ id: i.id, sku: i.sku, name: i.name, baseUom: i.baseUom }))}
                      balances={balances.map((b) => ({
                        warehouseId: b.warehouseId,
                        itemId: b.itemId,
                        onHandBaseQty: b.onHandBaseQty,
                      }))}
                    />
                  )}
                </div>
                <WarehouseStockGrid rows={stockRows} />
              </section>
            ),
          },
          {
            id: "movement",
            label: "Lập phiếu kho",
            content: canManageWarehouse ? (
              <StockMovementForm
                projects={projects}
                warehouses={warehouses}
                items={items}
                boqAllowances={boqAllowances}
                canOverrideBoq={canOverrideBoq}
              />
            ) : (
              <p className="rounded-xl border border-dashed border-slate-200 bg-white p-5 text-sm text-slate-500">
                Chỉ Giám đốc hoặc Thủ kho được lập phiếu nhập / xuất / điều chuyển kho.
              </p>
            ),
          },
          {
            id: "catalog",
            label: `Danh mục & Kho (${items.length} vật tư · ${warehouses.length} kho)`,
            content: (
              <div className="space-y-4">
                {canEditItem && (
                  <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
                    <p className="mb-2 text-xs text-slate-500">
                      Khai báo vật tư / thiết bị mới (kèm quy đổi Cuộn↔Mét nếu có):
                    </p>
                    <ItemCreateForm />
                  </div>
                )}
                <WarehouseManager
                  warehouses={warehouseRows}
                  projects={projects.map((p) => ({ id: p.id, code: p.code, name: p.name }))}
                  canEdit={canManageWarehouse}
                />
                <ItemCatalogManager items={itemCatalogRows} canEdit={canEditItem} canDelete={canDeleteItem} />
                <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
                  <h2 className="mb-3 text-base font-semibold text-slate-900">
                    Bộ Kit BOM &amp; Vật tư Tương đương ({kitItems.length})
                  </h2>
                  {kitItems.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      Chưa có vật tư nào được cấu hình Bộ Kit hoặc mã thay thế tương đương.
                    </p>
                  ) : (
                    <div className="grid gap-3 text-xs md:grid-cols-2">
                      {kitItems.map((it) => (
                        <div key={it.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                          <div className="font-semibold text-slate-900">
                            {it.sku} — {it.name}
                          </div>
                          {it.kitComponents.length > 0 && (
                            <ul className="mt-1.5 space-y-0.5 text-slate-600">
                              {it.kitComponents.map((kc) => (
                                <li key={kc.id}>
                                  • Thành phần Kit: {formatNumber(kc.quantityPerKit)} {kc.uom} × {kc.componentItem.sku} (
                                  {kc.componentItem.name})
                                </li>
                              ))}
                            </ul>
                          )}
                          {it.substitutes.length > 0 && (
                            <div className="mt-1.5 text-emerald-700">
                              Mã thay thế tương đương:{" "}
                              {it.substitutes.map((s) => `${s.substituteItem.sku} (${s.equivalenceNote ?? ""})`).join(", ")}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            ),
          },
          {
            id: "mat-rec",
            label: `Đối soát vật tư MAT-REC (${materialReconciliations.length})`,
            content: (
              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">Biên bản Đối soát Vật tư Cuối công trình (MAT-REC)</h2>
                    <p className="text-xs text-slate-500">
                      So sánh định mức BOQ đã duyệt với thực xuất / thu hồi, tính tỷ lệ hao hụt thực tế theo từng SKU.
                    </p>
                  </div>
                  {(role === "DIRECTOR" || role === "WAREHOUSE" || role === "PM_SITE") && (
                    <EditModalButton
                      title="Lập biên bản MAT-REC"
                      description="Chốt đối soát vật tư từ BOQ duyệt và toàn bộ phiếu xuất/thu hồi đã ghi sổ."
                      action={generateMaterialReconciliationAction}
                      fields={[
                        {
                          name: "projectId",
                          label: "Dự án *",
                          type: "select",
                          options: projects.map((p) => ({ value: p.id, label: `${p.code} — ${p.name}` })),
                          required: true,
                          fullWidth: true,
                        },
                        { name: "notes", label: "Ghi chú", type: "textarea", fullWidth: true },
                      ]}
                      triggerLabel="+ Lập MAT-REC"
                      triggerClassName="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                      submitLabel="Tạo biên bản"
                      showIcon={false}
                    />
                  )}
                </div>
                <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                  <table className="w-full min-w-[900px] text-left text-xs">
                    <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Số biên bản</th>
                        <th className="px-3 py-2">Dự án</th>
                        <th className="px-3 py-2 text-right">Định mức BOQ</th>
                        <th className="px-3 py-2 text-right">Thực xuất</th>
                        <th className="px-3 py-2 text-right">Thu hồi</th>
                        <th className="px-3 py-2 text-right">Hao hụt %</th>
                        <th className="px-3 py-2">Trạng thái</th>
                        <th className="px-3 py-2 text-right">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {materialReconciliations.length === 0 && (
                        <tr><td colSpan={8} className="px-3 py-6 text-center text-slate-500">Chưa có biên bản MAT-REC nào.</td></tr>
                      )}
                      {materialReconciliations.map((r) => (
                        <tr key={r.id}>
                          <td className="px-3 py-2 font-mono font-bold text-emerald-700">{r.recNo}</td>
                          <td className="px-3 py-2 text-slate-700">{r.project.code} — {r.project.name}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{formatCompactVnd(r.totalAllowedCost)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{formatCompactVnd(r.totalIssuedCost)}</td>
                          <td className="px-3 py-2 text-right tabular-nums text-emerald-700">{formatCompactVnd(r.totalReturnedCost)}</td>
                          <td className={`px-3 py-2 text-right font-semibold tabular-nums ${r.variancePct > 0 ? "text-rose-600" : "text-emerald-700"}`}>
                            {r.variancePct > 0 ? "+" : ""}{r.variancePct}%
                          </td>
                          <td className="px-3 py-2">
                            <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                              {r.status === "APPROVED" ? "Đã duyệt" : r.status === "SUBMITTED" ? "Chờ duyệt" : "Nháp"}
                            </span>
                            {r.approvedBy && <p className="text-[10px] text-slate-400">{r.approvedBy}</p>}
                          </td>
                          <td className="px-3 py-2 text-right">
                            <div className="flex flex-wrap justify-end gap-1">
                              <a
                                href={`/print/mat-rec/${r.id}`}
                                target="_blank"
                                rel="noreferrer"
                                className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                In
                              </a>
                              {r.status !== "APPROVED" && (
                                <ActionButton
                                  action={setMaterialReconciliationStatusAction}
                                  fields={{ id: r.id, status: r.status === "DRAFT" ? "SUBMITTED" : "APPROVED" }}
                                  label={r.status === "DRAFT" ? "Trình duyệt" : "Duyệt"}
                                  className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700"
                                />
                              )}
                              {role === "DIRECTOR" && r.status !== "APPROVED" && (
                                <ActionButton
                                  action={deleteMaterialReconciliationAction}
                                  fields={{ id: r.id }}
                                  label="Xoá"
                                  confirmText={`Xoá biên bản ${r.recNo}?`}
                                  className="rounded-md border border-rose-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-rose-600"
                                />
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ),
          },
          {
            id: "serials",
            label: `Sổ Serial thiết bị (${serialRows.length})`,
            content: (
              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">Truy xuất Serial / IMEI thiết bị</h2>
                    <p className="text-xs text-slate-500">
                      Vật tư bật “Theo dõi Serial” bắt buộc nhập đủ số serial khi nhập/xuất kho; tự gắn dự án &amp; phiếu kho để truy xuất bảo hành.
                    </p>
                  </div>
                  <ExportTableButton
                    fileName="ERPIRR-So-Serial"
                    sheetName="Serial"
                    headers={["Serial", "SKU", "Vật tư", "Kho", "Dự án", "Trạng thái", "Phiếu kho", "Ngày ghi nhận"]}
                    rows={serialRows.map((s) => [
                      s.serialNo,
                      s.item.sku,
                      s.item.name,
                      s.warehouse?.code ?? "—",
                      s.project?.code ?? "—",
                      s.status,
                      s.movement?.docNo ?? "—",
                      formatDateVi(s.createdAt),
                    ])}
                  />
                </div>
                <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                  <table className="w-full min-w-[860px] text-left text-xs">
                    <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Số Serial</th>
                        <th className="px-3 py-2">Vật tư</th>
                        <th className="px-3 py-2">Kho / Dự án</th>
                        <th className="px-3 py-2">Phiếu kho</th>
                        <th className="px-3 py-2">Trạng thái</th>
                        <th className="px-3 py-2">Ngày</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {serialRows.length === 0 && (
                        <tr><td colSpan={6} className="px-3 py-6 text-center text-slate-500">Chưa có serial nào được ghi nhận.</td></tr>
                      )}
                      {serialRows.map((s) => (
                        <tr key={s.id}>
                          <td className="px-3 py-2 font-mono font-bold text-slate-900">{s.serialNo}</td>
                          <td className="px-3 py-2">
                            <span className="font-mono text-[10px] font-bold text-emerald-700">{s.item.sku}</span> — {s.item.name}
                          </td>
                          <td className="px-3 py-2 text-slate-600">
                            {s.warehouse?.code ?? "—"}{s.project ? ` · ${s.project.code}` : ""}
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-600">{s.movement?.docNo ?? "—"}</td>
                          <td className="px-3 py-2">
                            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                              s.status === "IN_STOCK"
                                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                : s.status === "ISSUED"
                                  ? "border-sky-200 bg-sky-50 text-sky-700"
                                  : "border-slate-200 bg-slate-50 text-slate-600"
                            }`}>
                              {s.status === "IN_STOCK" ? "Trong kho" : s.status === "ISSUED" ? "Đã xuất dự án" : s.status}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-slate-600">{formatDateVi(s.createdAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ),
          },
          {
            id: "boq",
            label: `Đối soát BOQ (${boqRows.length})`,
            content: (
              <section className="space-y-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Đối soát Định mức BOQ ↔ Thực xuất / Hoàn trả
                  </h2>
                  <p className="text-xs text-slate-500">
                    Cảnh báo khi xuất kho vượt khối lượng BOQ (đã cộng hao hụt, đã rã Kit BOM). Chỉ Giám đốc được ghi đè ngoại lệ.
                  </p>
                </div>
                <BoqAllowanceGrid
                  rows={boqRows}
                  projects={projects.map((p) => ({ id: p.id, code: p.code, name: p.name }))}
                />
              </section>
            ),
          },
          {
            id: "ledger",
            label: `Sổ phiếu kho (${movements.length})`,
            content: (
              <section className="space-y-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Sổ cái Phiếu kho ({movements.length} phiếu gần nhất)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Xuất công trình, thu hồi, nhập kho NCC, điều chuyển &amp; kiểm kê — bấm dòng để xem chi tiết.
                  </p>
                </div>
                <StockMovementGrid rows={movementRows} />
              </section>
            ),
          },
        ]}
      />
    </div>
  );
}
