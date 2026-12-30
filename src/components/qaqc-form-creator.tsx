"use client";

import { useRef, useState, useTransition } from "react";
import { FileCheck2 } from "lucide-react";
import { createQaqcFormAction } from "@/app/actions";

interface QaqcCreatorProps {
  projects: Array<{ id: string; code: string; name: string }>;
  zones: Array<{ id: string; projectId: string; zoneCode: string; zoneName: string }>;
}

const RESULT_OPTIONS = [
  { value: "", label: "— Chưa kết luận —" },
  { value: "ĐẠT", label: "ĐẠT" },
  { value: "KHÔNG ĐẠT", label: "KHÔNG ĐẠT (yêu cầu làm lại)" },
];

export function QaqcFormCreator({ projects, zones }: QaqcCreatorProps) {
  const formRef = useRef<HTMLFormElement | null>(null);
  const [projectId, setProjectId] = useState(projects[0]?.id ?? "");
  const [formType, setFormType] = useState("PRESSURE_TEST");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const projectZones = zones.filter((z) => z.projectId === projectId);

  function handleSubmit(formData: FormData) {
    setError(null);
    setSuccess(null);
    startTransition(async () => {
      const res = await createQaqcFormAction(formData);
      if (!res.ok) {
        setError(res.error ?? "Không thể lưu biểu mẫu");
      } else {
        setSuccess(
          "Đã lưu biên bản QA/QC vào sổ hồ sơ. Bấm vào Số biên bản bên dưới để mở bản in A4 chuẩn."
        );
        formRef.current?.reset();
      }
    });
  }

  return (
    <form
      ref={formRef}
      action={handleSubmit}
      className="no-print rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
    >
      <div className="mb-4 flex items-start gap-2.5">
        <FileCheck2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Lập Biểu mẫu Nghiệm thu MEPF — Ngành Tưới
          </h2>
          <p className="text-xs text-slate-500">
            Hỗ trợ Submittal, MIR, WIR, Biên bản Thử áp đường ống, Chạy thử Zone &amp; Nghiệm thu bàn giao.
          </p>
        </div>
      </div>

      {error && (
        <div className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}
      {success && (
        <div className="mb-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
          {success}
        </div>
      )}

      {/* Hàng 1: Loại biểu mẫu & Dự án rộng để không cắt chữ */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Loại Form MEPF *
          </label>
          <select
            name="formType"
            value={formType}
            onChange={(e) => setFormType(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="SUBMITTAL">SUB — Trình duyệt Vật tư</option>
            <option value="MIR">MIR — Nghiệm thu Vật tư đầu vào</option>
            <option value="WIR">WIR — Nghiệm thu Công việc bị che khuất</option>
            <option value="PRESSURE_TEST">PT — Biên bản Thử áp Đường ống</option>
            <option value="COMMISSIONING">COM — Chạy thử Zone &amp; Lịch tưới</option>
            <option value="HANDOVER">HO — Nghiệm thu Bàn giao</option>
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Dự án *
          </label>
          <select
            name="projectId"
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} — {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Hàng 2: Tiêu đề, Zone & Người ký (tùy chọn) */}
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Tiêu đề biên bản *
          </label>
          <input
            name="title"
            required
            placeholder="VD: Thử áp tuyến ống nhánh Zone 02 trước khi lấp đất"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Zone áp dụng
          </label>
          <select
            name="zoneId"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">— Toàn dự án —</option>
            {projectZones.map((z) => (
              <option key={z.id} value={z.id}>
                {z.zoneCode} — {z.zoneName}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            TVGS / CĐT ký duyệt (nếu đã ký)
          </label>
          <input
            name="signedByClientName"
            placeholder="Để trống nếu mới Trình duyệt"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
      </div>

      {/* Hàng 3: Thông số kỹ thuật cân đối 3 cột theo đúng loại biên bản */}
      <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50/70 p-4">
        <p className="mb-3 text-[11px] font-bold uppercase tracking-wide text-slate-500">
          Thông số kỹ thuật / Kết quả kiểm tra
        </p>

        {formType === "PRESSURE_TEST" && (
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Áp suất thử (bar)
              </label>
              <input
                name="testPressureBar"
                type="number"
                min="0"
                step="any"
                placeholder="VD: 7.5"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Thời gian giữ áp (phút)
              </label>
              <input
                name="durationMinutes"
                type="number"
                min="0"
                placeholder="VD: 60"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Kết quả thử áp
              </label>
              <select
                name="result"
                defaultValue=""
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {RESULT_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {formType === "COMMISSIONING" && (
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Lưu lượng đo thực tế (m³/h)
              </label>
              <input
                name="measuredFlowM3h"
                type="number"
                min="0"
                step="any"
                placeholder="VD: 4.8"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Lịch tưới cài đặt trên tủ
              </label>
              <input
                name="controllerProgram"
                placeholder="VD: 05:30 & 17:30 — 12 phút/lần"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Kết quả kiểm tra độ phủ
              </label>
              <input
                name="coverageCheck"
                placeholder="VD: Đạt độ phủ > 95%"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>
          </div>
        )}

        {formType === "SUBMITTAL" && (
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Vật tư / Thiết bị trình duyệt
              </label>
              <input
                name="specItem"
                placeholder="VD: Đầu tưới Spray RainBird 1804"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Hãng / Model / Catalogue
              </label>
              <input
                name="specBrand"
                placeholder="VD: RainBird / 1804-SAM"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Kết quả trình duyệt
              </label>
              <select name="result" defaultValue="" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                {RESULT_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
          </div>
        )}

        {formType === "MIR" && (
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Số lô / CO-CQ / Phiếu giao
              </label>
              <input
                name="lotRef"
                placeholder="VD: LOT-2026-12 / CO-CQ đầy đủ"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Số lượng / Quy cách kiểm tra
              </label>
              <input
                name="inspectedQty"
                placeholder="VD: 600m ống HDPE Ø32 PN10"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Kết quả kiểm tra đầu vào
              </label>
              <select name="result" defaultValue="" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                {RESULT_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
          </div>
        )}

        {formType === "WIR" && (
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Hạng mục bị che khuất
              </label>
              <input
                name="hiddenWork"
                placeholder="VD: Tuyến ống nhánh Z01 trước khi lấp đất"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Độ sâu / Quy cách lắp đặt
              </label>
              <input
                name="elevationSpec"
                placeholder="VD: Chôn sâu 35cm, lót cát 10cm"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Kết quả nghiệm thu
              </label>
              <select name="result" defaultValue="" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                {RESULT_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
          </div>
        )}

        {formType === "HANDOVER" && (
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Hồ sơ / Bản vẽ hoàn công
              </label>
              <input
                name="asBuiltDocs"
                placeholder="VD: Bản vẽ hoàn công, sơ đồ Zone & van"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Hướng dẫn vận hành &amp; bảo trì
              </label>
              <input
                name="omGuide"
                placeholder="VD: Đã đào tạo kỹ thuật CĐT & bàn giao sổ O&M"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Kết quả bàn giao
              </label>
              <select name="result" defaultValue="" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                {RESULT_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[11px] text-slate-500">
          Chọn <strong>KHÔNG ĐẠT</strong> sẽ tự gắn trạng thái <em>Yêu cầu làm lại</em>. Để trống tên người ký nếu đang trình duyệt.
        </p>
        <button
          type="submit"
          disabled={isPending}
          className="rounded-lg bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
        >
          {isPending ? "Đang lưu biên bản..." : "Tạo Biểu mẫu QA/QC"}
        </button>
      </div>
    </form>
  );
}
