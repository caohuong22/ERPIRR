import { ItemCreateForm } from "@/components/item-create-form";
import { SectionTabs } from "@/components/section-tabs";
import { StockMovementForm } from "@/components/stock-movement-form";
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
};

export default async function WarehousePage() {
  const session = await getSession();
  const accessibleProjectIds = session ? await getAccessibleProjectIds(session.user) : null;
  const { items, warehouses, balances, movements, projects, boqAllowances, avgCosts } =
    await getWarehouseWorkspace(accessibleProjectIds);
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
    packUomName: it.uomConversions[0]?.uomName ?? null,
    packFactorToBase: it.uomConversions[0]?.factorToBase ?? null,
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

      <SectionTabs
        tabs={[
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
