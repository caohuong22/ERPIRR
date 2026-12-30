"use client";

import Link from "next/link";
import { approveQaqcFormAction, deleteQaqcFormAction, updateQaqcFormAction } from "@/app/qaqc-actions";
import { collectIpcPaymentAction, createIpcFromQaqcAction } from "@/app/ipc-actions";
import { ActionButton, EditModalButton, type ModalField } from "@/components/edit-modal";
import { SmartGrid, type SmartGridColumn } from "@/components/smart-grid";
import { StatusBadge } from "@/components/status-badge";

export const QAQC_TYPE_LABELS: Record<string, string> = {
  SUBMITTAL: "Submittal vật tư",
  MIR: "MIR — Kiểm tra vật tư",
  WIR: "WIR — Nghiệm thu công việc bị che khuất",
  PRESSURE_TEST: "Thử áp đường ống",
  COMMISSIONING: "Chạy thử / Commissioning",
  HANDOVER: "Biên bản bàn giao",
};

export const QAQC_PAYLOAD_LABELS: Record<string, string> = {
  testPressureBar: "Áp suất thử (bar)",
  durationMinutes: "Thời gian giữ áp (phút)",
  result: "Kết quả",
  measuredFlowM3h: "Lưu lượng đo (m³/h)",
  controllerProgram: "Lịch tưới cài đặt trên tủ",
  coverageCheck: "Kiểm tra độ phủ",
  specItem: "Vật tư / Thiết bị trình duyệt",
  specBrand: "Hãng / Model / Catalogue",
  supplierName: "Nhà cung cấp đề xuất",
  coCqDoc: "CO-CQ / Datasheet / Catalog",
  lotRef: "Số lô / CO-CQ / Phiếu giao",
  inspectedQty: "Số lượng / Quy cách kiểm tra",
  hiddenWork: "Hạng mục bị che khuất",
  elevationSpec: "Độ sâu / Quy cách lắp đặt",
  asBuiltDocs: "Hồ sơ / Bản vẽ hoàn công",
  omGuide: "Hướng dẫn vận hành & bảo trì",
};

export interface QaqcGridRow {
  id: string;
  formNo: string;
  formType: string;
  title: string;
  projectCode: string;
  projectName: string;
  zoneCode: string | null;
  status: string;
  createdAt: string;
  signedByClientName: string | null;
  signedAt: string | null;
  payloadEntries: { key: string; label: string; value: string }[];
  zoneId: string | null;
  projectId: string;
  testPressureBar: number | null;
  durationMinutes: number | null;
  testResult: string | null;
  measuredFlowM3h: number | null;
  controllerProgram: string | null;
  coverageCheck: string | null;
  specItem: string | null;
  specBrand: string | null;
  supplierName: string | null;
  coCqDoc: string | null;
  lotRef: string | null;
  inspectedQty: string | null;
  hiddenWork: string | null;
  elevationSpec: string | null;
  asBuiltDocs: string | null;
  omGuide: string | null;
  zones: Array<{ id: string; zoneCode: string; zoneName: string }>;
  attachments?: string[];
  ipcId?: string | null;
  ipcNo?: string | null;
  ipcStatus?: string | null;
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

function editFields(r: QaqcGridRow): ModalField[] {
  const fields: ModalField[] = [
    { name: "title", label: "Tiêu đề biên bản *", defaultValue: r.title, required: true, fullWidth: true },
    {
      name: "zoneId",
      label: "Zone áp dụng",
      type: "select",
      defaultValue: r.zoneId ?? "",
      options: [
        { value: "", label: "Toàn dự án / Không gắn Zone" },
        ...r.zones.map((z) => ({ value: z.id, label: `${z.zoneCode} — ${z.zoneName}` })),
      ],
      fullWidth: true,
    },
  ];
  const resultField: ModalField = {
    name: "result",
    label: "Kết quả đánh giá",
    type: "select",
    options: [
      { value: "", label: "— Chưa kết luận —" },
      { value: "ĐẠT", label: "ĐẠT" },
      { value: "KHÔNG ĐẠT", label: "KHÔNG ĐẠT (yêu cầu làm lại)" },
    ],
    defaultValue: r.testResult ?? "",
  };
  if (r.formType === "PRESSURE_TEST") {
    fields.push(
      { name: "testPressureBar", label: "Áp suất thử (bar)", type: "number", min: 0, defaultValue: r.testPressureBar ?? "" },
      { name: "durationMinutes", label: "Thời gian giữ áp (phút)", type: "number", min: 0, defaultValue: r.durationMinutes ?? "" },
      resultField
    );
  } else if (r.formType === "COMMISSIONING") {
    fields.push(
      { name: "measuredFlowM3h", label: "Lưu lượng đo (m³/h)", type: "number", min: 0, defaultValue: r.measuredFlowM3h ?? "" },
      { name: "controllerProgram", label: "Lịch tưới cài đặt trên tủ", defaultValue: r.controllerProgram ?? "" },
      { name: "coverageCheck", label: "Kết quả kiểm tra độ phủ", defaultValue: r.coverageCheck ?? "" }
    );
  } else if (r.formType === "SUBMITTAL") {
    fields.push(
      { name: "specItem", label: "Vật tư / Thiết bị trình duyệt", defaultValue: r.specItem ?? "" },
      { name: "specBrand", label: "Hãng / Model / Catalogue", defaultValue: r.specBrand ?? "" },
      { name: "supplierName", label: "Nhà cung cấp đề xuất", defaultValue: r.supplierName ?? "" },
      { name: "coCqDoc", label: "CO-CQ / Datasheet / Catalog", defaultValue: r.coCqDoc ?? "", fullWidth: true },
      resultField
    );
  } else if (r.formType === "MIR") {
    fields.push(
      { name: "lotRef", label: "Số lô / CO-CQ / Phiếu giao", defaultValue: r.lotRef ?? "" },
      { name: "inspectedQty", label: "Số lượng / Quy cách kiểm tra", defaultValue: r.inspectedQty ?? "" },
      resultField
    );
  } else if (r.formType === "WIR") {
    fields.push(
      { name: "hiddenWork", label: "Hạng mục bị che khuất", defaultValue: r.hiddenWork ?? "" },
      { name: "elevationSpec", label: "Độ sâu / Quy cách lắp đặt", defaultValue: r.elevationSpec ?? "" },
      resultField
    );
  } else if (r.formType === "HANDOVER") {
    fields.push(
      { name: "asBuiltDocs", label: "Hồ sơ / Bản vẽ hoàn công", defaultValue: r.asBuiltDocs ?? "" },
      { name: "omGuide", label: "Hướng dẫn vận hành & bảo trì", defaultValue: r.omGuide ?? "" },
      resultField
    );
  }
  fields.push({
    name: "signedByClientName",
    label: "Khách / CĐT ký duyệt (để trống = chưa ký, trạng thái Chờ duyệt)",
    defaultValue: r.signedByClientName ?? "",
    fullWidth: true,
  });
  return fields;
}

export function QaqcFormsGrid({
  rows,
  canEdit = false,
  canApprove = false,
  canCreateIpc = false,
}: {
  rows: QaqcGridRow[];
  canEdit?: boolean;
  canApprove?: boolean;
  canCreateIpc?: boolean;
}) {
  const typeOptions = Array.from(new Set(rows.map((r) => r.formType))).map((type) => ({
    value: type,
    label: QAQC_TYPE_LABELS[type] ?? type,
  }));
  const statusOptions = Array.from(new Set(rows.map((r) => r.status))).map((status) => ({
    value: status,
    label: status,
  }));
  const projectOptions = Array.from(new Set(rows.map((r) => r.projectCode)))
    .sort()
    .map((code) => ({ value: code, label: code }));

  const columns: SmartGridColumn<QaqcGridRow>[] = [
    {
      id: "formNo",
      header: "Số biên bản",
      value: (r) => r.formNo,
      cell: (r) => (
        <Link
          href={`/print/qaqc/${r.id}`}
          target="_blank"
          onClick={(e) => e.stopPropagation()}
          className="inline-flex rounded bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-bold text-white hover:bg-emerald-700"
        >
          {r.formNo}
        </Link>
      ),
    },
    {
      id: "formType",
      header: "Loại biểu mẫu",
      value: (r) => r.formType,
      groupable: true,
      cell: (r) => (
        <span className="text-xs font-semibold text-emerald-700">
          {QAQC_TYPE_LABELS[r.formType] ?? r.formType}
        </span>
      ),
      exportHeader: "Loại biểu mẫu",
      exportValue: (r) => QAQC_TYPE_LABELS[r.formType] ?? r.formType,
    },
    {
      id: "title",
      header: "Tiêu đề",
      value: (r) => r.title,
      cell: (r) => (
        <span className="block min-w-[220px] max-w-[360px] truncate text-xs font-medium text-slate-800" title={r.title}>
          {r.title}
        </span>
      ),
    },
    {
      id: "projectCode",
      header: "Dự án",
      value: (r) => r.projectCode,
      groupable: true,
      cell: (r) => (
        <div className="max-w-[170px]">
          <Link
            href={`/projects?q=${encodeURIComponent(r.projectCode)}`}
            onClick={(e) => e.stopPropagation()}
            className="font-mono text-[11px] font-bold text-emerald-700 hover:underline"
          >
            {r.projectCode}
          </Link>
          <p className="truncate text-[11px] text-slate-500">{r.projectName}</p>
        </div>
      ),
    },
    {
      id: "zoneCode",
      header: "Zone",
      value: (r) => r.zoneCode ?? "",
      cell: (r) => <span className="text-xs text-slate-600">{r.zoneCode ?? "—"}</span>,
    },
    {
      id: "createdAt",
      header: "Ngày lập",
      value: (r) => r.createdAt,
      cell: (r) => <span className="text-xs text-slate-600">{formatDateVN(r.createdAt)}</span>,
      exportHeader: "Ngày lập",
      exportValue: (r) => formatDateVN(r.createdAt),
    },
    {
      id: "status",
      header: "Trạng thái",
      value: (r) => r.status,
      groupable: true,
      cell: (r) => <StatusBadge value={r.status} />,
    },
    {
      id: "signed",
      header: "Khách ký duyệt",
      value: (r) => r.signedByClientName ?? "",
      cell: (r) =>
        r.signedByClientName ? (
          <span className="text-xs text-emerald-700">{r.signedByClientName}</span>
        ) : (
          <span className="text-[11px] text-slate-400">Chưa ký</span>
        ),
      exportHeader: "Khách ký duyệt",
    },
  ];

  return (
    <SmartGrid
      rows={rows}
      columns={columns}
      getRowId={(r) => r.id}
      searchText={(r) =>
        `${r.formNo} ${r.title} ${r.projectCode} ${r.projectName} ${r.zoneCode ?? ""} ${
          QAQC_TYPE_LABELS[r.formType] ?? r.formType
        } ${r.signedByClientName ?? ""}`
      }
      searchPlaceholder="Tìm không dấu: số biên bản, tiêu đề, dự án, zone..."
      filters={[
        { id: "project", label: "Tất cả dự án", options: projectOptions, value: (r) => r.projectCode },
        { id: "type", label: "Tất cả loại mẫu", options: typeOptions, value: (r) => r.formType },
        { id: "status", label: "Tất cả trạng thái", options: statusOptions, value: (r) => r.status },
      ]}
      groups={[
        { id: "formType", label: "Loại biểu mẫu", format: (v) => QAQC_TYPE_LABELS[v] ?? v },
        { id: "status", label: "Trạng thái" },
        { id: "projectCode", label: "Dự án" },
      ]}
      exportFileName="ERPIRR-QAQC"
      viewModule="QAQC"
      emptyText="Chưa có biên bản QA/QC phù hợp."
      rowActions={
        canEdit || canApprove || canCreateIpc
          ? (r) => (
              <div className="flex flex-wrap items-center gap-1.5">
                {canEdit && (
                  <EditModalButton
                    title={`Sửa biên bản ${r.formNo}`}
                    description={`${QAQC_TYPE_LABELS[r.formType] ?? r.formType} · ${r.projectCode}`}
                    action={updateQaqcFormAction}
                    hiddenFields={{ id: r.id }}
                    fields={editFields(r)}
                    deleteAction={deleteQaqcFormAction}
                    deleteConfirmText={`Xoá biên bản ${r.formNo} — ${r.title}?`}
                  />
                )}
                {canApprove && r.status === "SUBMITTED" && (
                  <ActionButton
                    action={approveQaqcFormAction}
                    fields={{ id: r.id }}
                    label="Duyệt"
                    confirmText={
                      r.formType === "HANDOVER"
                        ? `Duyệt biên bản bàn giao ${r.formNo}? Hệ thống sẽ TỰ ĐỘNG sinh hồ sơ bảo hành cho hợp đồng dự án.`
                        : `Duyệt biên bản ${r.formNo}?`
                    }
                    className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                  />
                )}
                {canCreateIpc && r.status === "APPROVED" && !r.ipcNo && (
                  <EditModalButton
                    title={`Lập IPC từ biên bản ${r.formNo}`}
                    description="Giá trị nghiệm thu sẽ trừ tiền giữ lại bảo hành theo hợp đồng để lập AR."
                    action={createIpcFromQaqcAction}
                    hiddenFields={{ qaqcFormId: r.id }}
                    fields={[
                      { name: "grossAmount", label: "Giá trị nghiệm thu (VNĐ) *", type: "number", min: 1, required: true, fullWidth: true },
                      { name: "dueDate", label: "Hạn thanh toán", type: "date", fullWidth: true },
                      { name: "notes", label: "Ghi chú", type: "textarea", fullWidth: true },
                    ]}
                    triggerLabel="Lập IPC"
                    triggerClassName="rounded-md border border-sky-200 bg-sky-50 px-2 py-1 text-[11px] font-semibold text-sky-700 hover:bg-sky-100"
                    submitLabel="Tạo IPC"
                    showIcon={false}
                  />
                )}
                {canCreateIpc && r.ipcNo && r.ipcStatus !== "PAID" && (
                  <ActionButton
                    action={collectIpcPaymentAction}
                    fields={{ ipcId: r.ipcId ?? "" }}
                    label="Thu IPC"
                    confirmText={`Thu tiền IPC ${r.ipcNo}?`}
                    className="rounded-md border border-emerald-200 bg-white px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50"
                  />
                )}
              </div>
            )
          : undefined
      }
      footerSummary={(filtered) => (
        <span>
          {filtered.length} biên bản · Đã duyệt: {filtered.filter((r) => r.status === "APPROVED").length} · Chờ duyệt:{" "}
          {filtered.filter((r) => r.status === "SUBMITTED").length}
        </span>
      )}
      renderDrawerTitle={(r) => (
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-bold text-white">
              {r.formNo}
            </span>
            <span className="text-[11px] font-semibold text-emerald-700">
              {QAQC_TYPE_LABELS[r.formType] ?? r.formType}
            </span>
            <StatusBadge value={r.status} />
          </div>
          <h2 className="mt-1.5 text-base font-bold text-slate-900">{r.title}</h2>
          <p className="text-xs text-slate-500">
            {r.projectCode} — {r.projectName}
            {r.zoneCode ? ` · Zone ${r.zoneCode}` : ""}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <a
              href={`/print/qaqc/${r.id}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
            >
              In / Xuất PDF biên bản
            </a>
            {r.ipcNo && (
              <span className="rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700">
                IPC {r.ipcNo} · {r.ipcStatus === "PAID" ? "Đã thu" : "Chờ thu"}
              </span>
            )}
          </div>
        </div>
      )}
      renderDrawer={(r) => (
        <div className="space-y-4 text-xs">
          <dl className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
            <div>
              <dt className="text-slate-500">Ngày lập</dt>
              <dd className="font-medium text-slate-800">{formatDateVN(r.createdAt)}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Khách ký duyệt</dt>
              <dd className="font-medium text-slate-800">
                {r.signedByClientName ? `${r.signedByClientName} (${formatDateVN(r.signedAt)})` : "Chưa ký"}
              </dd>
            </div>
          </dl>
          {r.payloadEntries.length > 0 ? (
            <div className="overflow-hidden rounded-xl border border-slate-200">
              <table className="w-full text-xs">
                <tbody>
                  {r.payloadEntries.map((entry) => (
                    <tr key={entry.key} className="border-b border-slate-100 last:border-b-0">
                      <td className="w-1/2 bg-slate-50/60 px-3 py-2 text-slate-500">{entry.label}</td>
                      <td className="px-3 py-2 font-semibold text-slate-800">{entry.value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-slate-200 p-4 text-slate-500">
              Biểu mẫu này không có thông số kỹ thuật kèm theo.
            </p>
          )}
          {r.attachments && r.attachments.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <p className="mb-1.5 font-semibold text-slate-700">Tệp đính kèm / CO-CQ / As-built ({r.attachments.length})</p>
              <ul className="space-y-1">
                {r.attachments.map((path, idx) => (
                  <li key={path}>
                    <a
                      href={`/api/files/${path}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-sky-700 underline hover:text-sky-900"
                    >
                      Tệp đính kèm #{idx + 1} ({path.split("/").pop()})
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {canEdit && (
            <div className="flex justify-end">
              <EditModalButton
                title={`Sửa biên bản ${r.formNo}`}
                description={`${QAQC_TYPE_LABELS[r.formType] ?? r.formType} · ${r.projectCode}`}
                action={updateQaqcFormAction}
                hiddenFields={{ id: r.id }}
                fields={editFields(r)}
                deleteAction={deleteQaqcFormAction}
                deleteConfirmText={`Xoá biên bản ${r.formNo} — ${r.title}?`}
              />
            </div>
          )}
        </div>
      )}
    />
  );
}
