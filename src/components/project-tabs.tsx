"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { collectMilestonePaymentAction, generateStandardWbsAction } from "@/app/project-actions";
import {
  approveBoqVersionAction,
  approveVariationOrderAction,
  createSurveyAction,
  deleteBoqLineAction,
  deleteContractAction,
  deleteMilestoneAction,
  deleteProjectTaskAction,
  deleteSubcontractOrderAction,
  deleteSubcontractProgressAction,
  deleteSurveyAction,
  deleteVariationOrderAction,
  deleteZoneAction,
  rejectBoqVersionAction,
  rejectVariationOrderAction,
  submitBoqVersionAction,
  updateBoqLineAction,
  updateContractAction,
  updateMilestoneAction,
  updateProjectTaskAction,
  updateSubcontractOrderAction,
  updateSurveyAction,
  updateVariationOrderAction,
  updateZoneAction,
  voidMilestoneCollectionAction,
} from "@/app/project-crud-actions";
import { BoqImportForm } from "@/components/boq-import-form";
import { ActionButton, EditModalButton } from "@/components/edit-modal";
import {
  AddBoqLineForm,
  AddZoneForm,
  ContractSubForms,
  CreateContractForm,
  SubcontractAndTaskForms,
} from "@/components/project-tab-forms";
import { ProjectLinkedPanel } from "@/components/project-linked-panel";
import { StatusBadge } from "@/components/status-badge";
import type { ExplodedMaterialRequirement } from "@/lib/domain/irrigation-math";
import type { ProjectFinancialSummary } from "@/lib/domain/project-finance";
import { formatDateVi, formatNumber, formatVnd } from "@/lib/format";
import type { UserOption } from "@/lib/queries/erp-queries";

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
  projectCode: string;
  viewer: { id: string; role: string };
  users: UserOption[];
  surveys: Array<{
    id: string;
    surveyNo: string;
    surveyTemplate: string;
    waterSource: string;
    staticPressureBar: number;
    flowAvailableM3h: number;
    powerSupply: string;
    cropOrLandscape: string | null;
    greenAreaM2: number;
    hasLandscapeDrawing: boolean;
    controllerLocation: string | null;
    tankLocation: string | null;
    aestheticRequirement: string | null;
    slopeDescription: string | null;
    waterQuality: string | null;
    filtrationRequirement: string | null;
    cropType: string | null;
    rowSpacingM: number;
    plantSpacingM: number;
    fertigationNeed: boolean;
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
    id: string;
    versionNo: number;
    title: string;
    status: string;
    approvedBy: string | null;
    approvedAt: string | Date | null;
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
      zoneId: string | null;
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
      dueDate: string | null;
    }>;
    variationOrders: Array<{
      id: string;
      voNo: string;
      description: string;
      reason: string;
      status: string;
      costDelta: number;
      sellDelta: number;
      daysExtension: number;
    }>;
  }>;
  subcontractors: Array<{ id: string; code: string; name: string }>;
  subcontractOrders: Array<{
    id: string;
    orderNo: string;
    scopeDescription: string;
    pricingMode: string;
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
    zoneId: string | null;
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
  canEditPlan: boolean;
  canEditCommercial: boolean;
  canEditMilestones: boolean;
  canEditField: boolean;
  canApproveVo: boolean;
  canApproveBoq: boolean;
  canDeleteContract: boolean;
}

const PHASE_OPTIONS = [
  { value: "P1_PREP", label: "1. Chuẩn bị & Định vị" },
  { value: "P2_MAIN_PUMP", label: "2. Trục chính & Trạm bơm" },
  { value: "P3_LATERAL_VALVE", label: "3. Ống nhánh & Van" },
  { value: "P4_PRESSURE_TEST", label: "4. Thử áp đường ống" },
  { value: "P5_EMITTER_CTRL", label: "5. Đầu tưới & Tủ điện" },
  { value: "P6_COMMISSION", label: "6. Chạy thử & Bàn giao" },
];

const EMITTER_OPTIONS = [
  { value: "SPRAY", label: "SPRAY — Béc phun" },
  { value: "ROTOR", label: "ROTOR — Béc xoay" },
  { value: "BUBBLER", label: "BUBBLER — Béc sủi" },
  { value: "DRIP_LINE", label: "DRIP_LINE — Dây nhỏ giọt" },
  { value: "MICRO_SPRINKLER", label: "MICRO_SPRINKLER — Béc vi phun" },
];

const VO_REASON_OPTIONS = [
  { value: "CLIENT_CHANGE", label: "Chủ đầu tư thay đổi" },
  { value: "SITE_CONDITION", label: "Điều kiện hiện trường" },
  { value: "TECH_ADJUSTMENT", label: "Điều chỉnh kỹ thuật" },
];

const WATER_SOURCE_OPTIONS = [
  { value: "CITY", label: "Nước thành phố / thủy cục" },
  { value: "WELL", label: "Giếng khoan" },
  { value: "POND", label: "Ao / hồ / kênh" },
  { value: "TANK", label: "Bồn / tank chứa" },
];

const POWER_OPTIONS = [
  { value: "1P_220V", label: "1 pha 220V" },
  { value: "3P_380V", label: "3 pha 380V" },
  { value: "SOLAR", label: "Điện mặt trời" },
];

function surveyFields(s: {
  surveyTemplate?: string;
  waterSource: string;
  staticPressureBar: number;
  flowAvailableM3h: number;
  powerSupply: string;
  cropOrLandscape: string | null;
  greenAreaM2?: number;
  hasLandscapeDrawing?: boolean;
  controllerLocation?: string | null;
  tankLocation?: string | null;
  aestheticRequirement?: string | null;
  slopeDescription?: string | null;
  waterQuality?: string | null;
  filtrationRequirement?: string | null;
  cropType?: string | null;
  rowSpacingM?: number;
  plantSpacingM?: number;
  fertigationNeed?: boolean;
  notes: string | null;
}) {
  return [
    {
      name: "surveyTemplate",
      label: "Mẫu khảo sát *",
      type: "select" as const,
      options: [
        { value: "LANDSCAPE", label: "Cảnh quan (Biệt thự / Resort / Công viên)" },
        { value: "AGRICULTURE", label: "Nông nghiệp (Trang trại / Vườn cây)" },
      ],
      defaultValue: s.surveyTemplate ?? "LANDSCAPE",
      required: true,
      fullWidth: true,
    },
    {
      name: "waterSource",
      label: "Nguồn nước *",
      type: "select" as const,
      options: WATER_SOURCE_OPTIONS,
      defaultValue: s.waterSource,
      required: true,
    },
    {
      name: "powerSupply",
      label: "Nguồn điện *",
      type: "select" as const,
      options: POWER_OPTIONS,
      defaultValue: s.powerSupply,
      required: true,
    },
    {
      name: "staticPressureBar",
      label: "Áp suất tĩnh (bar)",
      type: "number" as const,
      min: 0,
      defaultValue: s.staticPressureBar,
    },
    {
      name: "flowAvailableM3h",
      label: "Lưu lượng khả dụng (m³/h)",
      type: "number" as const,
      min: 0,
      defaultValue: s.flowAvailableM3h,
    },
    {
      name: "cropOrLandscape",
      label: "Cây trồng / Mô tả cảnh quan",
      defaultValue: s.cropOrLandscape ?? "",
      fullWidth: true,
    },
    // Mẫu Cảnh quan
    {
      name: "greenAreaM2",
      label: "[Cảnh quan] Diện tích mảng xanh (m²)",
      type: "number" as const,
      min: 0,
      defaultValue: s.greenAreaM2 ?? 0,
    },
    {
      name: "hasLandscapeDrawing",
      label: "[Cảnh quan] Có bản vẽ kiến trúc / cảnh quan",
      type: "checkbox" as const,
      defaultValue: s.hasLandscapeDrawing ?? false,
    },
    {
      name: "controllerLocation",
      label: "[Cảnh quan] Vị trí tủ điều khiển",
      defaultValue: s.controllerLocation ?? "",
    },
    {
      name: "tankLocation",
      label: "[Cảnh quan] Vị trí bể nước / nguồn cấp",
      defaultValue: s.tankLocation ?? "",
    },
    {
      name: "aestheticRequirement",
      label: "[Cảnh quan] Yêu cầu thẩm mỹ (âm đất, chống phá hoại...)",
      defaultValue: s.aestheticRequirement ?? "",
      fullWidth: true,
    },
    // Mẫu Nông nghiệp
    {
      name: "slopeDescription",
      label: "[Nông nghiệp] Độ dốc / Địa hình",
      defaultValue: s.slopeDescription ?? "",
    },
    {
      name: "waterQuality",
      label: "[Nông nghiệp] Chất lượng nước (cát, sét, phèn...)",
      defaultValue: s.waterQuality ?? "",
    },
    {
      name: "filtrationRequirement",
      label: "[Nông nghiệp] Yêu cầu lọc (cát / đĩa / ly tâm)",
      defaultValue: s.filtrationRequirement ?? "",
    },
    {
      name: "cropType",
      label: "[Nông nghiệp] Loại cây trồng",
      defaultValue: s.cropType ?? "",
    },
    {
      name: "rowSpacingM",
      label: "[Nông nghiệp] Khoảng cách hàng (m)",
      type: "number" as const,
      min: 0,
      step: "any",
      defaultValue: s.rowSpacingM ?? 0,
    },
    {
      name: "plantSpacingM",
      label: "[Nông nghiệp] Khoảng cách cây (m)",
      type: "number" as const,
      min: 0,
      step: "any",
      defaultValue: s.plantSpacingM ?? 0,
    },
    {
      name: "fertigationNeed",
      label: "[Nông nghiệp] Cần châm phân tự động",
      type: "checkbox" as const,
      defaultValue: s.fertigationNeed ?? false,
    },
    {
      name: "notes",
      label: "Ghi chú kỹ thuật",
      type: "textarea" as const,
      defaultValue: s.notes ?? "",
      fullWidth: true,
    },
  ];
}

type ProjectTabId = "zones" | "boq" | "execution" | "finance" | "linked";
const VALID_PROJECT_TABS = new Set<string>(["zones", "boq", "execution", "finance", "linked"]);

function ProjectTabUrlSync({ onTab }: { onTab: (tab: ProjectTabId) => void }) {
  const searchParams = useSearchParams();
  const raw = searchParams.get("tab");
  useEffect(() => {
    if (raw && VALID_PROJECT_TABS.has(raw)) {
      onTab(raw as ProjectTabId);
    }
  }, [raw, onTab]);
  return null;
}

export function ProjectTabs(props: ProjectTabsProps) {
  const [tab, setTab] = useState<ProjectTabId>("execution");
  const boqLocked = props.boq?.status === "APPROVED" || props.boq?.status === "SUBMITTED";
  const canEditBoqLines = props.canEditPlan && !boqLocked;

  const activateTab = useCallback((next: ProjectTabId) => {
    setTab(next);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const sp = new URLSearchParams(window.location.search);
      const raw = sp.get("tab");
      if (raw && VALID_PROJECT_TABS.has(raw)) setTab(raw as ProjectTabId);
      else setTab("execution");
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  function selectTab(next: ProjectTabId) {
    setTab(next);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", next);
    window.history.pushState({}, "", url.toString());
  }

  const tabs: Array<{ id: ProjectTabId; label: string }> = [
    { id: "zones", label: `1. Khảo sát & Zone (${props.zones.length})` },
    { id: "boq", label: "2. Bảng BOQ & Rã Kit" },
    { id: "execution", label: "3. Hợp đồng, VO & Tiến độ" },
    { id: "finance", label: "4. Ngân sách, P&L & Dòng tiền" },
    { id: "linked", label: "5. DSR, Ví & Trao đổi" },
  ];

  return (
    <div className="space-y-5">
      <Suspense fallback={null}>
        <ProjectTabUrlSync onTab={activateTab} />
      </Suspense>
      <div
        role="tablist"
        aria-label="Hồ sơ dự án"
        className="flex gap-1.5 overflow-x-auto border-b border-slate-200 pb-3 [scrollbar-width:thin]"
      >
        {tabs.map((t) => {
          const isActive = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => selectTab(t.id)}
              className={`shrink-0 whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? "bg-emerald-600 text-white shadow-xs"
                  : "border border-slate-200/80 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: ZONES & SURVEY */}
      {tab === "zones" && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-slate-900">
                Phiếu Khảo sát Hiện trường (Site Survey)
              </h3>
              {props.canEditPlan && (
                <EditModalButton
                  title="Thêm phiếu khảo sát"
                  description="Phiếu khảo sát SUR ghi nhận nguồn nước, áp suất, lưu lượng và nguồn điện hiện trường."
                  action={createSurveyAction}
                  hiddenFields={{ projectId: props.projectId }}
                  fields={surveyFields({
                    surveyTemplate: "LANDSCAPE",
                    waterSource: "CITY",
                    staticPressureBar: 2,
                    flowAvailableM3h: 3,
                    powerSupply: "1P_220V",
                    cropOrLandscape: null,
                    notes: null,
                  })}
                  triggerLabel="+ Thêm phiếu khảo sát"
                  triggerClassName="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                  showIcon={false}
                  submitLabel="Lưu phiếu khảo sát"
                />
              )}
            </div>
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
                    <div className="col-span-full flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-slate-900">{s.surveyNo}</span>
                      <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                        {s.surveyTemplate === "AGRICULTURE" ? "Mẫu Nông nghiệp" : "Mẫu Cảnh quan"}
                      </span>
                    </div>
                    <div>
                      <span className="text-xs text-slate-500">Nguồn nước</span>
                      <p className="font-semibold text-slate-900">{s.waterSource}</p>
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
                    <p className="col-span-full text-xs text-slate-600">
                      {s.surveyTemplate === "AGRICULTURE"
                        ? `Nông nghiệp · Độ dốc: ${s.slopeDescription || "—"} · Chất lượng nước: ${s.waterQuality || "—"} · Lọc: ${s.filtrationRequirement || "—"} · Hàng × cây: ${s.rowSpacingM || "—"} × ${s.plantSpacingM || "—"} m · Châm phân: ${s.fertigationNeed ? "Có" : "Không"}`
                        : `Cảnh quan · Diện tích mảng xanh: ${s.greenAreaM2 || "—"} m² · Bản vẽ: ${s.hasLandscapeDrawing ? "Có" : "Không"} · Tủ: ${s.controllerLocation || "—"} · Bể: ${s.tankLocation || "—"} · Thẩm mỹ: ${s.aestheticRequirement || "—"}`}
                    </p>
                    {s.notes && (
                      <p className="col-span-full text-xs text-slate-600">
                        Ghi chú kỹ thuật: {s.notes}
                      </p>
                    )}
                    {props.canEditPlan && (
                      <div className="col-span-full flex justify-end">
                        <EditModalButton
                          title={`Sửa phiếu khảo sát ${s.surveyNo}`}
                          action={updateSurveyAction}
                          hiddenFields={{ id: s.id }}
                          fields={surveyFields(s)}
                          deleteAction={deleteSurveyAction}
                          deleteConfirmText={`Xoá phiếu khảo sát ${s.surveyNo}?`}
                        />
                      </div>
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
                    {props.canEditPlan && <th className="px-4 py-3 text-right">Thao tác</th>}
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
                      {props.canEditPlan && (
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <EditModalButton
                            title={`Sửa Zone ${z.zoneCode}`}
                            action={updateZoneAction}
                            hiddenFields={{ id: z.id }}
                            fields={[
                              { name: "zoneCode", label: "Mã Zone *", defaultValue: z.zoneCode, required: true },
                              { name: "zoneName", label: "Tên Zone *", defaultValue: z.zoneName, required: true },
                              {
                                name: "emitterType",
                                label: "Loại đầu tưới *",
                                type: "select",
                                options: EMITTER_OPTIONS.some((o) => o.value === z.emitterType)
                                  ? EMITTER_OPTIONS
                                  : [...EMITTER_OPTIONS, { value: z.emitterType, label: z.emitterType }],
                                defaultValue: z.emitterType,
                                required: true,
                              },
                              { name: "areaM2", label: "Diện tích (m²)", type: "number", min: 0, defaultValue: z.areaM2 },
                              { name: "designFlowM3h", label: "Lưu lượng thiết kế (m³/h)", type: "number", min: 0, defaultValue: z.designFlowM3h },
                              { name: "workingPressureBar", label: "Áp vận hành (bar)", type: "number", min: 0, defaultValue: z.workingPressureBar },
                              { name: "valveSize", label: "Cỡ van", defaultValue: z.valveSize ?? "", placeholder: "VD: Ø27/34" },
                              { name: "controllerStationNo", label: "Kênh tủ điều khiển #", type: "number", min: 1, defaultValue: z.controllerStationNo ?? "" },
                              { name: "scheduleNote", label: "Lịch tưới dự kiến", defaultValue: z.scheduleNote ?? "", fullWidth: true },
                            ]}
                            deleteAction={deleteZoneAction}
                            deleteConfirmText={`Xoá Zone ${z.zoneCode}? Chỉ xoá được khi chưa dùng trong BOQ / công việc / nhật ký.`}
                          />
                        </td>
                      )}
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
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-semibold text-slate-900">
                    {props.boq
                      ? `BOQ v${props.boq.versionNo}: ${props.boq.title}`
                      : "Khởi tạo Dự toán BOQ cho Dự án"}
                  </h3>
                  {props.boq && <StatusBadge value={props.boq.status} />}
                </div>
                {props.boq && (
                  <p className="mt-0.5 text-xs text-slate-500">
                    Giá vốn dự toán: {formatVnd(props.boq.totalCost)} • Chào bán trước VAT:{" "}
                    {formatVnd(props.boq.totalSellBeforeTax)} • Biên lợi nhuận:{" "}
                    <strong className="text-emerald-700">{props.boq.marginPercent}%</strong>
                    {props.boq.status === "APPROVED" && props.boq.approvedBy && (
                      <> • Duyệt bởi {props.boq.approvedBy}{props.boq.approvedAt ? ` (${formatDateVi(props.boq.approvedAt)})` : ""}</>
                    )}
                  </p>
                )}
              </div>
              <div className="flex flex-col items-end gap-2 text-right">
                {props.boq && (
                  <>
                    <div>
                      <span className="text-xs text-slate-500">Tổng sau VAT (8%)</span>
                      <p className="text-lg font-bold text-slate-900">
                        {formatVnd(props.boq.totalSellAfterTax)}
                      </p>
                    </div>
                    <div className="flex flex-wrap justify-end gap-2">
                      <Link
                        href={`/projects/${props.projectId}/boq-compare`}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        So sánh phiên bản BOQ
                      </Link>
                      {props.boq.status !== "APPROVED" && props.boq.status !== "SUBMITTED" && props.canEditPlan && (
                        <ActionButton
                          action={submitBoqVersionAction}
                          fields={{ id: props.boq.id }}
                          label="Trình duyệt BOQ"
                          className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                        />
                      )}
                      {props.boq.status === "SUBMITTED" && props.canApproveBoq && (
                        <>
                          <ActionButton
                            action={approveBoqVersionAction}
                            fields={{ id: props.boq.id }}
                            label="Duyệt & khóa BOQ"
                            className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                          />
                          <ActionButton
                            action={rejectBoqVersionAction}
                            fields={{ id: props.boq.id }}
                            label="Từ chối BOQ"
                            confirmText={`Từ chối BOQ v${props.boq.versionNo}?`}
                            className="rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                          />
                        </>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>

            {boqLocked ? (
              <p
                className={`mb-3 rounded-lg border px-3 py-2 text-xs ${
                  props.boq?.status === "APPROVED"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-amber-200 bg-amber-50 text-amber-800"
                }`}
              >
                {props.boq?.status === "APPROVED"
                  ? `BOQ v${props.boq.versionNo} đã được duyệt và khóa — không sửa trực tiếp dòng BOQ. Cần điều chỉnh khối lượng/giá thì import BOQ phiên bản mới rồi trình duyệt lại.`
                  : `BOQ v${props.boq?.versionNo} đang chờ Giám đốc duyệt — tạm khóa chỉnh sửa để tránh thay đổi sau khi trình.`}
              </p>
            ) : (
              <>
                <BoqImportForm projectId={props.projectId} />
                <AddBoqLineForm
                  projectId={props.projectId}
                  zones={props.zones}
                  catalogItems={props.catalogItems}
                />
              </>
            )}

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
                      {canEditBoqLines && <th className="px-4 py-3 text-right">Thao tác</th>}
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
                          zones={props.zones}
                          canEdit={canEditBoqLines}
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
                  {props.canEditCommercial && (
                    <EditModalButton
                      title={`Sửa hợp đồng ${c.contractNo}`}
                      description="Giá hiện hành tự tính lại = giá gốc + tổng VO đã duyệt."
                      action={updateContractAction}
                      hiddenFields={{ id: c.id }}
                      fields={[
                        {
                          name: "originalValue",
                          label: "Giá trị hợp đồng gốc (VNĐ) *",
                          type: "number",
                          min: 0,
                          defaultValue: c.originalValue,
                          required: true,
                        },
                        {
                          name: "retentionPct",
                          label: "Giữ lại bảo hành (%)",
                          type: "number",
                          min: 0,
                          max: 20,
                          defaultValue: Math.round(c.retentionPct * 10000) / 100,
                        },
                        {
                          name: "warrantyMonths",
                          label: "Thời hạn bảo hành (tháng)",
                          type: "number",
                          min: 0,
                          max: 60,
                          defaultValue: c.warrantyMonths,
                        },
                      ]}
                      deleteAction={props.canDeleteContract ? deleteContractAction : undefined}
                      deleteConfirmText={`Xoá hợp đồng ${c.contractNo}? Chỉ xoá được khi chưa có IPC/thu tiền hoặc hồ sơ bảo hành.`}
                    />
                  )}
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
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold">{formatVnd(m.amount)}</span>
                            <StatusBadge value={m.status} />
                            {props.canEditMilestones &&
                              m.status !== "PAID" &&
                              m.status !== "INVOICED" && (
                                <EditModalButton
                                  title={`Sửa mốc thanh toán: ${m.milestoneName}`}
                                  action={updateMilestoneAction}
                                  hiddenFields={{ id: m.id }}
                                  fields={[
                                    {
                                      name: "milestoneName",
                                      label: "Tên mốc thanh toán *",
                                      defaultValue: m.milestoneName,
                                      required: true,
                                      fullWidth: true,
                                    },
                                    {
                                      name: "amount",
                                      label: "Số tiền mốc (VNĐ) *",
                                      type: "number",
                                      min: 0,
                                      defaultValue: m.amount,
                                      required: true,
                                    },
                                    {
                                      name: "dueDate",
                                      label: "Hạn thanh toán",
                                      type: "date",
                                      defaultValue: m.dueDate ? m.dueDate.slice(0, 10) : "",
                                    },
                                  ]}
                                  deleteAction={deleteMilestoneAction}
                                  deleteConfirmText={`Xoá mốc "${m.milestoneName}" (${formatVnd(m.amount)})?`}
                                />
                              )}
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
                            {m.status === "PAID" && props.canApproveVo && (
                              <ActionButton
                                action={voidMilestoneCollectionAction}
                                fields={{ milestoneId: m.id }}
                                label="Huỷ thu"
                                confirmText={`Huỷ giao dịch thu tiền mốc "${m.milestoneName}" (${formatVnd(m.amount)})? Hệ thống sẽ xoá phiếu thu & IPC liên quan và đưa mốc về Chờ thực hiện.`}
                                className="rounded border border-rose-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                              />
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
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold text-slate-900">{vo.voNo}</span>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <StatusBadge value={vo.status} />
                                {vo.status === "SUBMITTED" && props.canApproveVo && (
                                  <>
                                    <ActionButton
                                      action={approveVariationOrderAction}
                                      fields={{ id: vo.id }}
                                      label="Duyệt"
                                      className="rounded bg-emerald-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                                    />
                                    <ActionButton
                                      action={rejectVariationOrderAction}
                                      fields={{ id: vo.id }}
                                      label="Từ chối"
                                      confirmText={`Từ chối VO ${vo.voNo}?`}
                                      className="rounded border border-rose-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                                    />
                                  </>
                                )}
                                {vo.status !== "APPROVED" &&
                                  (props.canEditPlan || props.canEditCommercial) && (
                                    <EditModalButton
                                      title={`Sửa VO ${vo.voNo}`}
                                      description="Lưu xong VO quay lại trạng thái Chờ duyệt (SUBMITTED)."
                                      action={updateVariationOrderAction}
                                      hiddenFields={{ id: vo.id }}
                                      fields={[
                                        {
                                          name: "reason",
                                          label: "Lý do phát sinh *",
                                          type: "select",
                                          options: VO_REASON_OPTIONS,
                                          defaultValue: vo.reason,
                                          required: true,
                                          fullWidth: true,
                                        },
                                        {
                                          name: "description",
                                          label: "Mô tả nội dung phát sinh *",
                                          type: "textarea",
                                          defaultValue: vo.description,
                                          required: true,
                                          fullWidth: true,
                                        },
                                        {
                                          name: "costDelta",
                                          label: "Chênh lệch chi phí (VNĐ)",
                                          type: "number",
                                          defaultValue: vo.costDelta,
                                        },
                                        {
                                          name: "sellDelta",
                                          label: "Chênh lệch giá bán (VNĐ)",
                                          type: "number",
                                          defaultValue: vo.sellDelta,
                                        },
                                        {
                                          name: "daysExtension",
                                          label: "Gia hạn ngày",
                                          type: "number",
                                          min: 0,
                                          defaultValue: vo.daysExtension,
                                        },
                                      ]}
                                      deleteAction={deleteVariationOrderAction}
                                      deleteConfirmText={`Xoá VO ${vo.voNo}?`}
                                    />
                                  )}
                              </div>
                            </div>
                            <p className="mt-1 text-slate-600">{vo.description}</p>
                            <p className="mt-1 font-semibold text-emerald-700">
                              {vo.sellDelta >= 0 ? "+" : ""}
                              {formatVnd(vo.sellDelta)} (+{vo.daysExtension} ngày)
                              {vo.status !== "APPROVED" && (
                                <span className="ml-1 font-normal text-slate-500">
                                  · chưa cộng vào HĐ cho tới khi Giám đốc duyệt
                                </span>
                              )}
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
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-slate-900">
                  Tiến độ Thi công (Cập nhật từ Báo cáo ngày DSR)
                </h3>
                {props.canEditPlan && (
                  <ActionButton
                    action={generateStandardWbsAction}
                    fields={{ projectId: props.projectId }}
                    label="Khởi tạo WBS 6 giai đoạn"
                    confirmText="Bổ sung các giai đoạn WBS chuẩn MEPF ngành tưới còn thiếu cho dự án này (không xoá đầu việc hiện có)?"
                    className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                  />
                )}
              </div>
              <div className="space-y-3">
                {props.tasks.map((t) => (
                  <div key={t.id} className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-slate-800">
                        {t.title} {t.zone ? `(${t.zone.zoneCode})` : ""}
                      </span>
                      <span className="flex items-center gap-2">
                        <span className="font-semibold text-emerald-700">
                          {formatNumber(t.completedQty)}/{formatNumber(t.targetQty)} {t.uom} (
                          {t.progressPct}%)
                        </span>
                        {props.canEditPlan && (
                          <EditModalButton
                            title={`Sửa đầu việc WBS: ${t.title}`}
                            action={updateProjectTaskAction}
                            hiddenFields={{ id: t.id }}
                            fields={[
                              {
                                name: "phaseCode",
                                label: "Giai đoạn *",
                                type: "select",
                                options: PHASE_OPTIONS,
                                defaultValue: t.phaseCode,
                                required: true,
                                fullWidth: true,
                              },
                              { name: "title", label: "Tên đầu việc *", defaultValue: t.title, required: true, fullWidth: true },
                              { name: "targetQty", label: "Khối lượng mục tiêu *", type: "number", min: 0, defaultValue: t.targetQty, required: true },
                              {
                                name: "uom",
                                label: "ĐVT *",
                                type: "select",
                                options: ["m", "bộ", "cụm", "tuyến", "cái"].map((u) => ({ value: u, label: u })),
                                defaultValue: ["m", "bộ", "cụm", "tuyến", "cái"].includes(t.uom) ? t.uom : "m",
                                required: true,
                              },
                              {
                                name: "zoneId",
                                label: "Zone",
                                type: "select",
                                defaultValue: t.zoneId ?? "",
                                options: [
                                  { value: "", label: "Toàn dự án" },
                                  ...props.zones.map((z) => ({ value: z.id, label: `${z.zoneCode} — ${z.zoneName}` })),
                                ],
                                fullWidth: true,
                              },
                            ]}
                            deleteAction={deleteProjectTaskAction}
                            deleteConfirmText={`Xoá đầu việc "${t.title}"?`}
                          />
                        )}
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
                        <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-slate-900">
                          <span>
                            {ord.orderNo} — {ord.subcontractor.name}
                          </span>
                          <span className="flex items-center gap-2">
                            {formatVnd(ord.contractAmount)}
                            {props.canEditField && (
                              <EditModalButton
                                title={`Sửa giao khoán ${ord.orderNo}`}
                                description={`Thầu phụ: ${ord.subcontractor.name}`}
                                action={updateSubcontractOrderAction}
                                hiddenFields={{ id: ord.id }}
                                fields={[
                                  {
                                    name: "scopeDescription",
                                    label: "Phạm vi công việc *",
                                    type: "textarea",
                                    defaultValue: ord.scopeDescription,
                                    required: true,
                                    fullWidth: true,
                                  },
                                  {
                                    name: "pricingMode",
                                    label: "Hình thức khoán *",
                                    type: "select",
                                    options: [
                                      { value: "UNIT_RATE", label: "Khoán theo đơn giá" },
                                      { value: "LUMP_SUM", label: "Khoán trọn gói" },
                                    ],
                                    defaultValue: ord.pricingMode,
                                    required: true,
                                  },
                                  {
                                    name: "contractAmount",
                                    label: "Giá trị khoán (VNĐ) *",
                                    type: "number",
                                    min: 0,
                                    defaultValue: ord.contractAmount,
                                    required: true,
                                  },
                                ]}
                                deleteAction={deleteSubcontractOrderAction}
                                deleteConfirmText={`Xoá giao khoán ${ord.orderNo}?`}
                              />
                            )}
                          </span>
                        </div>
                        <p className="mt-1 text-slate-600">{ord.scopeDescription}</p>
                        <p className="mt-1 text-emerald-700">
                          Đã nghiệm thu: <strong>{formatVnd(paidSum)}</strong> (
                          {ord.progressRecords.length} đợt)
                        </p>
                        {ord.progressRecords.length > 0 && (
                          <ul className="mt-1.5 space-y-1 border-t border-slate-200 pt-1.5">
                            {ord.progressRecords.map((pr) => (
                              <li key={pr.id} className="flex flex-wrap items-center justify-between gap-2 rounded bg-white px-2 py-1 text-[11px]">
                                <span>
                                  Đợt {pr.periodNo}: {pr.workDonePct}% · nghiệm thu {formatVnd(pr.certifiedAmount)} · trả {formatVnd(pr.netPayableAmount)}
                                </span>
                                {props.canCollectPayment && (
                                  <ActionButton
                                    action={deleteSubcontractProgressAction}
                                    fields={{ progressId: pr.id }}
                                    label="Huỷ đợt"
                                    confirmText={`Huỷ đợt nghiệm thu ${pr.periodNo} của giao khoán ${ord.orderNo}? Phiếu chi thanh toán liên quan cũng bị xoá.`}
                                    className="rounded border border-rose-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                                  />
                                )}
                              </li>
                            ))}
                          </ul>
                        )}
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
                    <th className="px-4 py-2.5 text-right">Đã cam kết (PO/GK)</th>
                    <th className="px-4 py-2.5 text-right">Còn khả dụng</th>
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
                      <td className="px-4 py-2.5 text-right text-sky-700">
                        {formatVnd(bv.committedCost)}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right font-medium ${
                          bv.availableAfterCommit < 0 ? "text-rose-600" : "text-slate-700"
                        }`}
                      >
                        {formatVnd(bv.availableAfterCommit)}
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

      {/* TAB 5: LINKED DSR, WALLET, COMMENTS, MEMBERS & AUDIT */}
      {tab === "linked" && (
        <ProjectLinkedPanel
          projectId={props.projectId}
          projectCode={props.projectCode}
          viewer={props.viewer}
          users={props.users}
        />
      )}
    </div>
  );
}

function SectionBlock({
  sectionCode,
  sectionTitle,
  lines,
  zones,
  canEdit,
}: {
  sectionCode: string;
  sectionTitle: string;
  lines: NonNullable<ProjectTabsProps["boq"]>["lines"];
  zones: ProjectTabsProps["zones"];
  canEdit: boolean;
}) {
  return (
    <>
      <tr className="bg-slate-100/80 font-semibold text-slate-900">
        <td colSpan={canEdit ? 8 : 7} className="px-4 py-2 text-xs uppercase tracking-wide">
          {sectionCode}. {sectionTitle}
        </td>
      </tr>
      {lines.map((line) => (
        <tr key={line.id} className="hover:bg-slate-50">
          <td className="px-4 py-2.5">
            <div className="flex items-center gap-2">
              <Link
                href={`/warehouse?tab=catalog&q=${encodeURIComponent(line.item.sku)}`}
                className="font-mono text-xs text-emerald-700 hover:underline"
              >
                {line.item.sku}
              </Link>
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
          {canEdit && (
            <td className="whitespace-nowrap px-4 py-2.5 text-right">
              <EditModalButton
                title={`Sửa dòng BOQ — ${line.item.sku}`}
                description={`${line.item.name} (${line.uom})`}
                action={updateBoqLineAction}
                hiddenFields={{ id: line.id }}
                fields={[
                  { name: "qty", label: "Số lượng *", type: "number", min: 0, defaultValue: line.qty, required: true },
                  {
                    name: "wastagePct",
                    label: "Hao hụt (%)",
                    type: "number",
                    min: 0,
                    max: 50,
                    defaultValue: Math.round(line.wastagePct * 10000) / 100,
                  },
                  {
                    name: "unitSellPrice",
                    label: "Đơn giá bán (VNĐ) *",
                    type: "number",
                    min: 0,
                    defaultValue: line.unitSellPrice,
                    required: true,
                  },
                  {
                    name: "zoneId",
                    label: "Zone áp dụng",
                    type: "select",
                    defaultValue: line.zoneId ?? "",
                    options: [
                      { value: "", label: "Chung dự án" },
                      ...zones.map((z) => ({ value: z.id, label: `${z.zoneCode} — ${z.zoneName}` })),
                    ],
                  },
                ]}
                deleteAction={deleteBoqLineAction}
                deleteConfirmText={`Xoá dòng BOQ ${line.item.sku} — ${line.item.name}?`}
              />
            </td>
          )}
        </tr>
      ))}
    </>
  );
}
