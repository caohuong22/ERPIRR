import { PrintButton } from "@/components/print-button";
import { QaqcFormCreator } from "@/components/qaqc-form-creator";
import {
  QAQC_PAYLOAD_LABELS,
  QaqcFormsGrid,
  type QaqcGridRow,
} from "@/components/qaqc-grid";
import { getQaqcWorkspace } from "@/lib/queries/erp-queries";

export const dynamic = "force-dynamic";

export default async function QaqcPage() {
  const { forms, projects, zones } = await getQaqcWorkspace();

  const rows: QaqcGridRow[] = forms.map((f) => {
    let payloadEntries: QaqcGridRow["payloadEntries"] = [];
    if (f.formPayloadJson) {
      try {
        const parsed = JSON.parse(f.formPayloadJson) as Record<string, unknown>;
        payloadEntries = Object.entries(parsed).map(([key, value]) => ({
          key,
          label: QAQC_PAYLOAD_LABELS[key] ?? key,
          value: typeof value === "object" && value !== null ? JSON.stringify(value) : String(value),
        }));
      } catch {
        payloadEntries = [];
      }
    }
    return {
      id: f.id,
      formNo: f.formNo,
      formType: f.formType,
      title: f.title,
      projectCode: f.project.code,
      projectName: f.project.name,
      zoneCode: f.zone?.zoneCode ?? null,
      status: f.status,
      createdAt: f.createdAt.toISOString(),
      signedByClientName: f.signedByClientName,
      signedAt: f.signedAt ? f.signedAt.toISOString() : null,
      payloadEntries,
    };
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Bộ Biểu mẫu QA/QC Chuẩn MEPF Ngành Tưới
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Quản lý hồ sơ trình duyệt, nghiệm thu lắp đặt, thử áp đường ống và bàn giao thông số Zone.
          </p>
        </div>
        <PrintButton />
      </div>

      <QaqcFormCreator projects={projects} zones={zones} />

      <div className="space-y-2">
        <h2 className="text-base font-semibold text-slate-900">
          Sổ biên bản QA/QC ({forms.length} hồ sơ)
        </h2>
        <QaqcFormsGrid rows={rows} />
      </div>
    </div>
  );
}
