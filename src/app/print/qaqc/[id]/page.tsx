import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatDateVi } from "@/lib/format";
import { canAccessProject } from "@/lib/project-access";

export const dynamic = "force-dynamic";

const QAQC_TYPE_LABELS: Record<string, string> = {
  SUBMITTAL: "Submittal vật tư",
  MIR: "MIR — Kiểm tra vật tư",
  WIR: "WIR — Nghiệm thu công việc bị che khuất",
  PRESSURE_TEST: "Thử áp đường ống",
  COMMISSIONING: "Chạy thử / Commissioning",
  HANDOVER: "Biên bản bàn giao",
};

const PAYLOAD_LABELS: Record<string, string> = {
  testPressureBar: "Áp suất thử (bar)",
  durationMinutes: "Thời gian giữ áp (phút)",
  result: "Kết quả",
  measuredFlowM3h: "Lưu lượng đo (m³/h)",
  controllerProgram: "Lịch tưới cài đặt trên tủ",
  coverageCheck: "Kiểm tra độ phủ",
  specItem: "Vật tư / Thiết bị trình duyệt",
  specBrand: "Hãng / Model / Catalogue",
  supplierName: "Nhà cung cấp đề xuất / Supplier",
  coCqDoc: "CO-CQ / Datasheet / Catalog",
  lotRef: "Số lô / CO-CQ / Phiếu giao",
  inspectedQty: "Số lượng / Quy cách kiểm tra",
  hiddenWork: "Hạng mục bị che khuất",
  elevationSpec: "Độ sâu / Quy cách lắp đặt",
  asBuiltDocs: "Hồ sơ / Bản vẽ hoàn công",
  omGuide: "Hướng dẫn vận hành & bảo trì",
};

const STATUS_LABELS: Record<string, string> = {
  DRAFT: "Bản nháp",
  SUBMITTED: "Chờ duyệt",
  APPROVED: "Đã duyệt",
  REJECTED_REWORK: "Yêu cầu làm lại",
  REJECTED: "Từ chối",
};

export default async function QaqcPrintPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await getSession();
  if (!session) redirect(`/login?next=/print/qaqc/${id}`);

  const form = await prisma.qaqcForm.findUnique({
    where: { id },
    include: {
      zone: true,
      project: {
        include: {
          customer: { select: { name: true } },
          province: { select: { name: true } },
          commune: { select: { name: true } },
        },
      },
    },
  });
  if (!form) notFound();
  if (!(await canAccessProject(session.user, form.projectId))) notFound();

  let payload: Record<string, unknown> = {};
  if (form.formPayloadJson) {
    try {
      payload = JSON.parse(form.formPayloadJson) as Record<string, unknown>;
    } catch {
      payload = {};
    }
  }
  const payloadEntries = Object.entries(payload);
  const address = [
    form.project.addressDetail ?? form.project.siteAddress,
    form.project.commune?.name,
    form.project.province?.name,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <div className="mx-auto max-w-[820px] bg-white p-6 text-slate-900 print:p-0">
      <div className="no-print mb-5 flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
        <Link href="/qaqc" className="text-xs font-semibold text-slate-600 hover:text-slate-900">
          ← Quay lại sổ QA/QC
        </Link>
        <PrintButton />
      </div>

      <header className="flex items-start justify-between gap-4 border-b-2 border-slate-900 pb-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-emerald-700">ERPIRR — Hồ sơ Nghiệm thu MEPF</p>
          <h1 className="mt-1 text-xl font-bold">BIÊN BẢN {QAQC_TYPE_LABELS[form.formType] ?? form.formType}</h1>
          <p className="text-[10px] uppercase tracking-wider text-slate-500">ERPIRR / MEPF IRRIGATION QA&amp;QC RECORD — {form.formType}</p>
          <p className="mt-1 text-sm">Số: <strong>{form.formNo}</strong></p>
        </div>
        <div className="text-right text-xs">
          <p>Ngày lập: <strong>{formatDateVi(form.createdAt)}</strong></p>
          <p className="mt-1">Trạng thái: <strong>{STATUS_LABELS[form.status] ?? form.status}</strong></p>
        </div>
      </header>

      <section className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 rounded-lg border border-slate-300 p-3 text-sm">
        <div className="col-span-2">
          <span className="text-xs text-slate-500">Dự án:</span>{" "}
          <strong>{form.project.code} — {form.project.name}</strong>
        </div>
        <div>
          <span className="text-xs text-slate-500">Chủ đầu tư:</span>{" "}
          <span className="font-medium">{form.project.customer.name}</span>
        </div>
        <div>
          <span className="text-xs text-slate-500">Địa điểm:</span>{" "}
          <span className="font-medium">{address || "—"}</span>
        </div>
        <div>
          <span className="text-xs text-slate-500">Hạng mục / Zone:</span>{" "}
          <span className="font-medium">
            {form.zone ? `${form.zone.zoneCode} — ${form.zone.zoneName}` : "Toàn dự án"}
          </span>
        </div>
        <div>
          <span className="text-xs text-slate-500">Tiêu đề biên bản:</span>{" "}
          <span className="font-medium">{form.title}</span>
        </div>
      </section>

      <section className="mt-5">
        <h2 className="text-sm font-bold uppercase tracking-wide">Thông số kỹ thuật / Kết quả kiểm tra</h2>
        {payloadEntries.length > 0 ? (
          <table className="mt-2 w-full border-collapse text-sm">
            <thead>
              <tr className="bg-slate-100 text-left">
                <th className="border border-slate-300 px-3 py-2">Hạng mục kiểm tra</th>
                <th className="border border-slate-300 px-3 py-2">Kết quả / Giá trị</th>
              </tr>
            </thead>
            <tbody>
              {payloadEntries.map(([key, value]) => (
                <tr key={key}>
                  <td className="border border-slate-300 px-3 py-2">{PAYLOAD_LABELS[key] ?? key}</td>
                  <td className="border border-slate-300 px-3 py-2 font-medium">
                    {typeof value === "object" && value !== null ? JSON.stringify(value) : String(value)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="mt-2 rounded border border-dashed border-slate-300 p-3 text-sm text-slate-500">
            Biểu mẫu này không có thông số kỹ thuật riêng kèm theo.
          </p>
        )}
      </section>

      {form.attachmentsJson && (() => {
        try {
          const parsed: unknown = JSON.parse(form.attachmentsJson);
          const files = Array.isArray(parsed) ? parsed.filter((p): p is string => typeof p === "string") : [];
          if (files.length === 0) return null;
          return (
            <section className="mt-5 rounded-lg border border-slate-300 p-3 text-xs">
              <h2 className="text-sm font-bold uppercase tracking-wide">Tài liệu đính kèm / Attachments</h2>
              <ul className="mt-2 space-y-1">
                {files.map((path, index) => (
                  <li key={path}>
                    <a href={`/api/files/${path}`} target="_blank" rel="noreferrer" className="text-sky-700 underline">
                      {path.split("/").pop() ?? `Tệp #${index + 1}`}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          );
        } catch {
          return null;
        }
      })()}

      <section className="mt-8 grid grid-cols-2 gap-8 text-center text-sm">
        <div>
          <p className="font-semibold">ĐẠI DIỆN NHÀ THẦU / KỸ SƯ</p>
          <p className="text-xs text-slate-500">(Ký, ghi rõ họ tên)</p>
          <div className="h-24" />
          <p className="border-t border-slate-400 pt-1 text-xs text-slate-500">Chưa ký</p>
        </div>
        <div>
          <p className="font-semibold">ĐẠI DIỆN TVGS / CHỦ ĐẦU TƯ</p>
          <p className="text-xs text-slate-500">(Ký, ghi rõ họ tên)</p>
          <div className="flex h-24 items-end justify-center">
            {form.signedByClientName && (
              <p className="text-base font-bold italic">{form.signedByClientName}</p>
            )}
          </div>
          <p className="border-t border-slate-400 pt-1 text-xs text-slate-500">
            {form.signedByClientName
              ? `Đã ký ngày ${formatDateVi(form.signedAt)}`
              : "Chưa ký duyệt"}
          </p>
        </div>
      </section>

      <footer className="mt-8 border-t border-slate-200 pt-2 text-center text-[10px] text-slate-400">
        ERPIRR · In từ hệ thống ngày {formatDateVi(new Date())} · {form.formNo}
      </footer>
    </div>
  );
}
