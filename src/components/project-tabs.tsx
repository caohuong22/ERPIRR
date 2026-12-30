"use client";

import { useState } from "react";
import { collectMilestonePaymentAction } from "@/app/project-actions";
import { BoqImportForm } from "@/components/boq-import-form";
import {
  AddBoqLineForm,
  AddZoneForm,
  ContractSubForms,
  CreateContractForm,
  SubcontractAndTaskForms,
} from "@/components/project-tab-forms";
import { StatusBadge } from "@/components/status-badge";
import type { ExplodedMaterialRequirement } from "@/lib/domain/irrigation-math";
import type { ProjectFinancialSummary } from "@/lib/domain/project-finance";
import { formatDateVi, formatNumber, formatVnd } from "@/lib/format";

const BUDGET_CATEGORY_LABELS: Record<string, string> = {
  MATERIAL: "Vật tư & Thiết bị (Đã trừ thu hồi)",
  INTERNAL_LABOR: "Nhân công & Kỹ thuật Nội bộ",
  CASUAL_LABOR: "Thợ thời vụ / Công nhật",
  SUBCONTRACT: "Đội thi công / Thầu phụ giao khoán",
  EQUIPMENT_RENTAL: "Thuê máy đào / Máy hàn",
  SITE_OVERHEAD: "Chi phí hiện trường & Đi lại",
};

interface ProjectTabsProps {
  projectId: string;
  surveys: Array<{
    id: string;
    surveyNo: string;
    waterSource: string;
    staticPressureBar: number;
    flowAvailableM3h: number;
    powerSupply: string;
    cropOrLandscape: string | null;
    notes: string | null;
  }>;
  zones: Array<{
    id: string;
    zoneCode: string;
    zoneName: string;
    areaM2: number;
    emitterType: string;
    designFlowM3h: number;
    workingPressureBar: number;
    valveSize: string | null;
    controllerStationNo: number | null;
    scheduleNote: string | null;
  }>;
  boq: {
    versionNo: number;
    title: string;
    status: string;
    totalCost: number;
    totalSellBeforeTax: number;
    vatAmount: number;
    totalSellAfterTax: number;
    marginPercent: number;
    sections: Array<{
      id: string;
      sectionCode: string;
      title: string;
    }>;
    lines: Array<{
      id: string;
      sectionId: string;
      qty: number;
      uom: string;
      wastagePct: number;
      effectiveQty: number;
      unitCost: number;
      unitSellPrice: number;
      lineCost: number;
      lineTotal: number;
      zone: { zoneCode: string } | null;
      item: { sku: string; name: string; itemType: string; brand: string | null };
    }>;
  } | null;
  catalogItems: Array<{
    id: string;
    sku: string;
    name: string;
    baseUom: string;
    listPrice: number;
    itemType: string;
  }>;
  explodedMaterials: ExplodedMaterialRequirement[];
  contracts: Array<{
    id: string;
    contractNo: string;
    originalValue: number;
    currentValue: number;
    retentionPct: number;
    warrantyMonths: number;
    milestones: Array<{
      id: string;
      sequenceNo: number;
      milestoneName: string;
      percentage: number;
      amount: number;
      status: string;
    }>;
    variationOrders: Array<{
      id: string;
      voNo: string;
      description: string;
      status: string;
      sellDelta: number;
      daysExtension: number;
    }>;
  }>;
  subcontractors: Array<{ id: string; code: string; name: string }>;
  subcontractOrders: Array<{
    id: string;
    orderNo: string;
    scopeDescription: string;
    contractAmount: number;
    subcontractor: { name: string };
    progressRecords: Array<{
      id: string;
      periodNo: number;
      workDonePct: number;
      certifiedAmount: number;
      netPayableAmount: number;
    }>;
  }>;
  tasks: Array<{
    id: string;
    phaseCode: string;
    title: string;
    targetQty: number;
    completedQty: number;
    uom: string;
    progressPct: number;
    status: string;
    zone: { zoneCode: string } | null;
  }>;
  qaqcForms: Array<{
    id: string;
    formNo: string;
    formType: string;
    title: string;
    status: string;
    signedByClientName: string | null;
  }>;
  payments: Array<{
    id: string;
    paymentNo: string;
    direction: string;
    targetName: string;
    referenceDocNo: string | null;
    amount: number;
    paymentDate: string;
    notes: string | null;
  }>;
  stockMovements: Array<{
    id: string;
    docNo: string;
    movementType: string;
    postedAt: string;
    notes: string | null;
    lines: Array<{
      id: string;
      inputQty: number;
      inputUom: string;
      baseQty: number;
      totalCost: number;
      item: { sku: string; name: string; baseUom: string };
    }>;
  }>;
  finance: ProjectFinancialSummary;
  canCollectPayment: boolean;
}

export function ProjectTabs(props: ProjectTabsProps) {
  const [tab, setTab] = useState<"zones" | "boq" | "execution" | "finance">("execution");

  const tabs = [
    { id: "zones", label: `1. Khảo sát & Zone (${props.zones.length})` },
    { id: "boq", label: "2. Bảng BOQ & Rã Kit" },
    { id: "execution", label: "3. Hợp đồng, VO & Tiến độ" },
    { id: "finance", label: "4. Ngân sách, P&L & Dòng tiền" },
  ] as const;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
              tab === t.id
                ? "bg-emerald-600 text-white shadow-xs"
                : "bg-white text-slate-600 hover:bg-slate-100"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: ZONES & SURVEY */}
      {tab === "zones" && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-base font-semibold text-slate-900">
              Phiếu Khảo sát Hiện trường (Site Survey)
            </h3>
            {props.surveys.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">
                Chưa có phiếu khảo sát cho dự án này.
              </p>
            ) : (
              <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {props.surveys.map((s) => (
                  <div
                    key={s.id}
                    className="col-span-full grid gap-3 rounded-lg bg-slate-50 p-4 text-sm sm:grid-cols-4"
                  >
                    <div>
                      <span className="text-xs text-slate-500">Mã phiếu & Nguồn nước</span>
                      <p className="font-semibold text-slate-900">
                        {s.surveyNo} • {s.waterSource}
                      </p>
                    </div>
                    <div>
                      <span className="text-xs text-slate-500">Áp lực tĩnh / Lưu lượng</span>
                      <p className="font-semibold text-slate-900">
                        {s.staticPressureBar} bar • {s.flowAvailableM3h} m³/h
                      </p>
                    </div>
                    <div>
                      <span className="text-xs text-slate-500">Nguồn điện</span>
                      <p className="font-semibold text-slate-900">{s.powerSupply}</p>
                    </div>
                    <div>
                      <span className="text-xs text-slate-500">Cây trồng / Cảnh quan</span>
                      <p className="font-medium text-slate-800">{s.cropOrLandscape ?? "—"}</p>
                    </div>
                    {s.notes && (
                      <p className="col-span-full text-xs text-slate-600">
                        Ghi chú kỹ thuật: {s.notes}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="mb-3 text-base font-semibold text-slate-900">
              Bảng Thiết kế Thủy lực theo Zone / Lô tưới
            </h3>
            <AddZoneForm projectId={props.projectId} />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Zone / Lô</th>
                    <th className="px-4 py-3">Loại đầu tưới</th>
                    <th className="px-4 py-3 text-right">Diện tích</th>
                    <th className="px-4 py-3 text-right">Lưu lượng</th>
                    <th className="px-4 py-3 text-right">Áp vận hành</th>
                    <th className="px-4 py-3">Van / Kênh Tủ</th>
                    <th className="px-4 py-3">Lịch tưới dự kiến</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {props.zones.map((z) => (
                    <tr key={z.id}>
                      <td className="px-4 py-3">
                        <span className="font-semibold text-emerald-700">{z.zoneCode}</span>
                        <div className="text-xs text-slate-700">{z.zoneName}</div>
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-slate-700">
                        {z.emitterType}
                      </td>
                      <td className="px-4 py-3 text-right">{formatNumber(z.areaM2)} m²</td>
                      <td className="px-4 py-3 text-right font-medium">
                        {z.designFlowM3h} m³/h
                      </td>
                      <td className="px-4 py-3 text-right">{z.workingPressureBar} bar</td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        Van {z.valveSize ?? "—"} • Kênh #{z.controllerStationNo ?? "—"}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {z.scheduleNote ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: BOQ & MATERIAL TAKEOFF */}
      {tab === "boq" && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  {props.boq
                    ? `BOQ v${props.boq.versionNo}: ${props.boq.title}`
                    : "Khởi tạo Dự toán BOQ cho Dự án"}
                </h3>
                {props.boq && (
                  <p className="mt-0.5 text-xs text-slate-500">
                    Giá vốn dự toán: {formatVnd(props.boq.totalCost)} • Chào bán trước VAT:{" "}
                    {formatVnd(props.boq.totalSellBeforeTax)} • Biên lợi nhuận:{" "}
                    <strong className="text-emerald-700">{props.boq.marginPercent}%</strong>
                  </p>
                )}
              </div>
              {props.boq && (
                <div className="text-right">
                  <span className="text-xs text-slate-500">Tổng sau VAT (8%)</span>
                  <p className="text-lg font-bold text-slate-900">
                    {formatVnd(props.boq.totalSellAfterTax)}
                  </p>
                </div>
              )}
            </div>

            <BoqImportForm projectId={props.projectId} />
            <AddBoqLineForm
              projectId={props.projectId}
              zones={props.zones}
              catalogItems={props.catalogItems}
            />

            {props.boq && (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Hạng mục / Vật tư</th>
                      <th className="px-4 py-3">Zone</th>
                      <th className="px-4 py-3 text-right">SL Dự toán</th>
                      <th className="px-4 py-3 text-right">Hao hụt</th>
                      <th className="px-4 py-3 text-right">SL Tính giá</th>
                      <th className="px-4 py-3 text-right">Đơn giá bán</th>
                      <th className="px-4 py-3 text-right">Thành tiền</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {props.boq.sections.map((sec) => {
                      const secLines = props.boq!.lines.filter(
                        (l) => l.sectionId === sec.id
                      );
                      return (
                        <SectionBlock
                          key={sec.id}
                          sectionCode={sec.sectionCode}
                          sectionTitle={sec.title}
                          lines={secLines}
                        />
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {props.explodedMaterials.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="text-base font-semibold text-slate-900">
                Bảng Tổng hợp Vật tư Ròng (Material Take-off — Đã rã Bộ Kit & Cộng hao hụt)
              </h3>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">Mã SKU</th>
                      <th className="px-4 py-2.5">Tên vật tư gốc</th>
                      <th className="px-4 py-2.5 text-right">Tổng nhu cầu ròng</th>
                      <th className="px-4 py-2.5">Đơn vị gốc</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {props.explodedMaterials.map((m) => (
                      <tr key={m.itemId}>
                        <td className="px-4 py-2 font-mono text-xs font-semibold text-emerald-700">
                          {m.sku}
                        </td>
                        <td className="px-4 py-2">{m.name}</td>
                        <td className="px-4 py-2 text-right font-semibold">
                          {formatNumber(m.requiredBaseQty)}
                        </td>
                        <td className="px-4 py-2 text-xs text-slate-600">{m.baseUom}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: CONTRACTS, VO, SUBCONTRACTS, TASKS & QA/QC */}
      {tab === "execution" && (
        <div className="space-y-6">
          {props.contracts.length === 0 ? (
            <CreateContractForm
              projectId={props.projectId}
              suggestedValue={props.boq?.totalSellAfterTax ?? 0}
            />
          ) : (
            props.contracts.map((c) => (
              <div key={c.id} className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">
                      Hợp đồng {c.contractNo}
                    </h3>
                    <p className="text-xs text-slate-500">
                      Giá gốc: {formatVnd(c.originalValue)} • Giá hiện hành (+VO):{" "}
                      <strong>{formatVnd(c.currentValue)}</strong> • Giữ lại bảo hành:{" "}
                      {c.retentionPct * 100}% ({c.warrantyMonths} tháng)
                    </p>
                  </div>
                </div>

                <ContractSubForms projectId={props.projectId} contractId={c.id} />

                <div className="mt-4 grid gap-5 lg:grid-cols-2">
                  <div>
                    <h4 className="mb-2 text-xs font-semibold uppercase text-slate-500">
                      Mốc Thanh toán (Milestones) & Thu tiền IPC
                    </h4>
                    <div className="space-y-2">
                      {c.milestones.map((m) => (
                        <div
                          key={m.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
                        >
                          <div>
                            <span className="font-semibold text-slate-800">
                              {m.milestoneName}
                            </span>
                            <span className="ml-1.5 text-slate-500">({m.percentage}%)</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold">{formatVnd(m.amount)}</span>
                            <StatusBadge value={m.status} />
                            {props.canCollectPayment &&
                              (m.status === "PENDING" || m.status === "READY") && (
                              <form action={collectMilestonePaymentAction}>
                                <input type="hidden" name="milestoneId" value={m.id} />
                                <input type="hidden" name="projectId" value={props.projectId} />
                                <button
                                  type="submit"
                                  className="rounded bg-emerald-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-emerald-700"
                                >
                                  Thu tiền
                                </button>
                              </form>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <h4 className="mb-2 text-xs font-semibold uppercase text-slate-500">
                      Phụ lục Phát sinh (Variation Orders - VO)
                    </h4>
                    {c.variationOrders.length === 0 ? (
                      <p className="text-xs text-slate-500">Chưa có phát sinh VO.</p>
                    ) : (
                      <div className="space-y-2">
                        {c.variationOrders.map((vo) => (
                          <div
                            key={vo.id}
                            className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs"
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-slate-900">{vo.voNo}</span>
                              <StatusBadge value={vo.status} />
                            </div>
                            <p className="mt-1 text-slate-600">{vo.description}</p>
                            <p className="mt-1 font-semibold text-emerald-700">
                              {vo.sellDelta >= 0 ? "+" : ""}
                              {formatVnd(vo.sellDelta)} (+{vo.daysExtension} ngày)
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}

          {/* Forms thêm đầu việc WBS & Giao khoán Đội thi công */}
          <SubcontractAndTaskForms
            projectId={props.projectId}
            zones={props.zones}
            subcontractors={props.subcontractors}
            subcontractOrders={props.subcontractOrders}
          />

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="mb-3 text-base font-semibold text-slate-900">
                Tiến độ Thi công (Cập nhật từ Báo cáo ngày DSR)
              </h3>
              <div className="space-y-3">
                {props.tasks.map((t) => (
                  <div key={t.id} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800">
                        {t.title} {t.zone ? `(${t.zone.zoneCode})` : ""}
                      </span>
                      <span className="font-semibold text-emerald-700">
                        {formatNumber(t.completedQty)}/{formatNumber(t.targetQty)} {t.uom} (
                        {t.progressPct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-emerald-600"
                        style={{ width: `${Math.min(100, t.progressPct)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="mb-3 text-base font-semibold text-slate-900">
                Hợp đồng Giao khoán Đội Thi công
              </h3>
              {props.subcontractOrders.length === 0 ? (
                <p className="text-xs text-slate-500">Chưa có giao khoán đội thi công.</p>
              ) : (
                <div className="space-y-2.5 text-xs">
                  {props.subcontractOrders.map((ord) => {
                    const paidSum = ord.progressRecords.reduce(
                      (s, r) => s + r.certifiedAmount,
                      0
                    );
                    return (
                      <div
                        key={ord.id}
                        className="rounded-lg border border-slate-100 bg-slate-50 p-3"
                      >
                        <div className="flex justify-between font-semibold text-slate-900">
                          <span>
                            {ord.orderNo} — {ord.subcontractor.name}
                          </span>
                          <span>{formatVnd(ord.contractAmount)}</span>
                        </div>
                        <p className="mt-1 text-slate-600">{ord.scopeDescription}</p>
                        <p className="mt-1 text-emerald-700">
                          Đã nghiệm thu: <strong>{formatVnd(paidSum)}</strong> (
                          {ord.progressRecords.length} đợt)
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="mb-3 text-base font-semibold text-slate-900">
              Hồ sơ Nghiệm thu & QA/QC MEPF
            </h3>
            <div className="space-y-2">
              {props.qaqcForms.map((f) => (
                <div
                  key={f.id}
                  className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-bold text-slate-800">{f.formNo}</span>{" "}
                    <span className="text-slate-600">• {f.title}</span>
                    {f.signedByClientName && (
                      <div className="text-[11px] text-slate-500">
                        Ký duyệt: {f.signedByClientName}
                      </div>
                    )}
                  </div>
                  <StatusBadge value={f.status} />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: BUDGET, P&L & CASHFLOW */}
      {tab === "finance" && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <span className="text-xs text-slate-500">Doanh thu HĐ (+VO)</span>
              <p className="mt-1 text-xl font-bold text-slate-900">
                {formatVnd(props.finance.contractRevenue)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <span className="text-xs text-slate-500">Chi phí thực tế tổng hợp</span>
              <p className="mt-1 text-xl font-bold text-slate-900">
                {formatVnd(props.finance.totalActualCost)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <span className="text-xs text-slate-500">Lãi gộp Dự án</span>
              <p className="mt-1 text-xl font-bold text-emerald-700">
                {formatVnd(props.finance.grossProfit)} ({props.finance.grossMarginPct}%)
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <span className="text-xs text-slate-500">Dòng tiền Ròng (Thu - Chi)</span>
              <p
                className={`mt-1 text-xl font-bold ${
                  props.finance.netCashflow >= 0 ? "text-emerald-700" : "text-rose-600"
                }`}
              >
                {formatVnd(props.finance.netCashflow)}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="mb-3 text-base font-semibold text-slate-900">
              Đối soát Trần Ngân sách BOQ vs. Thực chi Hiện trường
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Nhóm chi phí</th>
                    <th className="px-4 py-2.5 text-right">Trần Ngân sách</th>
                    <th className="px-4 py-2.5 text-right">Thực tế đã ghi nhận</th>
                    <th className="px-4 py-2.5 text-right">Còn lại</th>
                    <th className="px-4 py-2.5 text-right">Tỷ lệ dùng</th>
                    <th className="px-4 py-2.5">Cảnh báo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {props.finance.budgetVariances.map((bv) => (
                    <tr key={bv.costCategory}>
                      <td className="px-4 py-2.5 font-medium text-slate-800">
                        {BUDGET_CATEGORY_LABELS[bv.costCategory] ?? bv.costCategory}
                      </td>
                      <td className="px-4 py-2.5 text-right">{formatVnd(bv.budgetCap)}</td>
                      <td className="px-4 py-2.5 text-right font-semibold">
                        {formatVnd(bv.actualCost)}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {formatVnd(bv.remainingAmount)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-medium">
                        {bv.utilizationPct}%
                      </td>
                      <td className="px-4 py-2.5">
                        <StatusBadge value={bv.alertStatus} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="mb-3 text-base font-semibold text-slate-900">
                Sổ Thu / Chi Dòng tiền Dự án
              </h3>
              <div className="space-y-2 text-xs">
                {props.payments.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2"
                  >
                    <div>
                      <span className="font-bold text-slate-800">{p.paymentNo}</span> •{" "}
                      <span>{p.targetName}</span>
                      <div className="text-[11px] text-slate-500">
                        {formatDateVi(p.paymentDate)} • {p.notes ?? p.referenceDocNo}
                      </div>
                    </div>
                    <span
                      className={`font-bold ${
                        p.direction === "INBOUND_AR" ? "text-emerald-700" : "text-rose-600"
                      }`}
                    >
                      {p.direction === "INBOUND_AR" ? "+" : "-"}
                      {formatVnd(p.amount)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="mb-3 text-base font-semibold text-slate-900">
                Biến động Vật tư Dự án (Xuất kho vs. Thu hồi thừa)
              </h3>
              <div className="space-y-2.5 text-xs">
                {props.stockMovements.map((m) => {
                  const total = m.lines.reduce((s, l) => s + l.totalCost, 0);
                  return (
                    <div
                      key={m.id}
                      className="rounded-lg border border-slate-100 bg-slate-50 p-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-800">
                          {m.docNo} (
                          {m.movementType === "ISSUE_PROJECT"
                            ? "Xuất công trình"
                            : "Hoàn trả kho"}
                          )
                        </span>
                        <span
                          className={`font-bold ${
                            m.movementType === "RETURN_PROJECT"
                              ? "text-emerald-700"
                              : "text-slate-900"
                          }`}
                        >
                          {m.movementType === "RETURN_PROJECT" ? "-" : "+"}
                          {formatVnd(total)}
                        </span>
                      </div>
                      <p className="mt-1 text-slate-600">{m.notes}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SectionBlock({
  sectionCode,
  sectionTitle,
  lines,
}: {
  sectionCode: string;
  sectionTitle: string;
  lines: NonNullable<ProjectTabsProps["boq"]>["lines"];
}) {
  return (
    <>
      <tr className="bg-slate-100/80 font-semibold text-slate-900">
        <td colSpan={7} className="px-4 py-2 text-xs uppercase tracking-wide">
          {sectionCode}. {sectionTitle}
        </td>
      </tr>
      {lines.map((line) => (
        <tr key={line.id} className="hover:bg-slate-50">
          <td className="px-4 py-2.5">
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs text-slate-500">{line.item.sku}</span>
              {line.item.itemType === "KIT" && (
                <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">
                  KIT BOM
                </span>
              )}
            </div>
            <div className="font-medium text-slate-800">{line.item.name}</div>
          </td>
          <td className="px-4 py-2.5 text-xs text-slate-600">
            {line.zone?.zoneCode ?? "Chung"}
          </td>
          <td className="px-4 py-2.5 text-right">
            {formatNumber(line.qty)} {line.uom}
          </td>
          <td className="px-4 py-2.5 text-right text-xs text-slate-500">
            {Math.round(line.wastagePct * 100)}%
          </td>
          <td className="px-4 py-2.5 text-right font-medium">
            {formatNumber(line.effectiveQty)} {line.uom}
          </td>
          <td className="px-4 py-2.5 text-right">{formatVnd(line.unitSellPrice)}</td>
          <td className="px-4 py-2.5 text-right font-semibold text-slate-900">
            {formatVnd(line.lineTotal)}
          </td>
        </tr>
      ))}
    </>
  );
}
