import { PrintButton } from "@/components/print-button";
import { QaqcFormCreator } from "@/components/qaqc-form-creator";
import {
  QAQC_PAYLOAD_LABELS,
  QaqcFormsGrid,
  type QaqcGridRow,
} from "@/components/qaqc-grid";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getAccessibleProjectIds } from "@/lib/project-access";
import { getQaqcWorkspace } from "@/lib/queries/erp-queries";

export const dynamic = "force-dynamic";

export default async function QaqcPage() {
  const session = await getSession();
  const accessibleProjectIds = session ? await getAccessibleProjectIds(session.user) : null;
  const { forms, projects, zones } = await getQaqcWorkspace(accessibleProjectIds);
  const ipcs = await prisma.invoiceIpc.findMany({
    where: { qaqcFormId: { in: forms.map((f) => f.id) } },
    select: { id: true, qaqcFormId: true, ipcNo: true, status: true },
  });
  const ipcByForm = new Map(ipcs.map((i) => [i.qaqcFormId, i]));
  const role = session?.user.role ?? "";
  const canEdit = role === "DIRECTOR" || role === "PM_SITE" || role === "DESIGN";
  const canCreateIpc = role === "DIRECTOR" || role === "ACCOUNTING";

  const rows: QaqcGridRow[] = forms.map((f) => {
    let payloadEntries: QaqcGridRow["payloadEntries"] = [];
    let parsedPayload: Record<string, unknown> = {};
    if (f.formPayloadJson) {
      try {
        parsedPayload = JSON.parse(f.formPayloadJson) as Record<string, unknown>;
        payloadEntries = Object.entries(parsedPayload).map(([key, value]) => ({
          key,
          label: QAQC_PAYLOAD_LABELS[key] ?? key,
          value: typeof value === "object" && value !== null ? JSON.stringify(value) : String(value),
        }));
      } catch {
        payloadEntries = [];
        parsedPayload = {};
      }
    }
    const num = (v: unknown) => (typeof v === "number" ? v : null);
    const str = (v: unknown) => (typeof v === "string" ? v : null);
    let attachments: string[] = [];
    if (f.attachmentsJson) {
      try {
        const parsedAttachments: unknown = JSON.parse(f.attachmentsJson);
        if (Array.isArray(parsedAttachments)) {
          attachments = parsedAttachments.filter((p): p is string => typeof p === "string");
        }
      } catch {
        attachments = [];
      }
    }
    const linkedIpc = ipcByForm.get(f.id) ?? null;
    return {
      id: f.id,
      formNo: f.formNo,
      formType: f.formType,
      title: f.title,
      projectId: f.projectId,
      projectCode: f.project.code,
      projectName: f.project.name,
      zoneId: f.zoneId,
      zoneCode: f.zone?.zoneCode ?? null,
      status: f.status,
      createdAt: f.createdAt.toISOString(),
      signedByClientName: f.signedByClientName,
      signedAt: f.signedAt ? f.signedAt.toISOString() : null,
      payloadEntries,
      testPressureBar: num(parsedPayload.testPressureBar),
      durationMinutes: num(parsedPayload.durationMinutes),
      testResult: str(parsedPayload.result),
      measuredFlowM3h: num(parsedPayload.measuredFlowM3h),
      controllerProgram: str(parsedPayload.controllerProgram),
      coverageCheck: str(parsedPayload.coverageCheck),
      specItem: str(parsedPayload.specItem),
      specBrand: str(parsedPayload.specBrand),
      supplierName: str(parsedPayload.supplierName),
      coCqDoc: str(parsedPayload.coCqDoc),
      lotRef: str(parsedPayload.lotRef),
      inspectedQty: str(parsedPayload.inspectedQty),
      hiddenWork: str(parsedPayload.hiddenWork),
      elevationSpec: str(parsedPayload.elevationSpec),
      asBuiltDocs: str(parsedPayload.asBuiltDocs),
      omGuide: str(parsedPayload.omGuide),
      zones: zones
        .filter((z) => z.projectId === f.projectId)
        .map((z) => ({ id: z.id, zoneCode: z.zoneCode, zoneName: z.zoneName })),
      attachments,
      ipcId: linkedIpc?.id ?? null,
      ipcNo: linkedIpc?.ipcNo ?? null,
      ipcStatus: linkedIpc?.status ?? null,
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
        {rows.length > 0 && <PrintButton label="In danh sách QA/QC" />}
      </div>

      <QaqcFormCreator projects={projects} zones={zones} />

      <div className="space-y-2">
        <h2 className="text-base font-semibold text-slate-900">
          Sổ biên bản QA/QC ({forms.length} hồ sơ)
        </h2>
        <QaqcFormsGrid rows={rows} canEdit={canEdit} canApprove={canEdit} canCreateIpc={canCreateIpc} />
      </div>
    </div>
  );
}
