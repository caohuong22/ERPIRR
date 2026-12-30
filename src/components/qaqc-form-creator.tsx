"use client";

import { useState, useTransition } from "react";
import { FileCheck2 } from "lucide-react";
import { createQaqcFormAction } from "@/app/actions";

interface QaqcCreatorProps {
  projects: Array<{ id: string; code: string; name: string }>;
  zones: Array<{ id: string; projectId: string; zoneCode: string; zoneName: string }>;
}

export function QaqcFormCreator({ projects, zones }: QaqcCreatorProps) {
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
        setSuccess("Đã lưu biểu mẫu QA/QC MEPF vào hồ sơ dự án!");
      }
    });
  }

  return (
    <form
      action={handleSubmit}
      className="no-print rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
    >
      <div className="mb-4 flex items-center gap-2">
        <FileCheck2 className="h-5 w-5 text-emerald-600" />
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Lập Biểu mẫu Nghiệm thu MEPF - Ngành Tưới
          </h2>
          <p className="text-xs text-slate-500">
            Hỗ trợ Submittal, MIR, WIR, Biên bản Thử áp đường ống, Chạy thử Zone & Bàn giao lịch tưới.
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
            Loại Form MEPF *
          </label>
          <select
            name="formType"
            value={formType}
            onChange={(e) => setFormType(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="SUBMITTAL">SUB — Trình duyệt Vật tư</option>
            <option value="MIR">MIR — Nghiệm thu Vật tư đầu vào</option>
            <option value="WIR">WIR — Nghiệm thu Công việc khuất</option>
            <option value="PRESSURE_TEST">PT — Biên bản Thử áp Đường ống</option>
            <option value="COMMISSIONING">COM — Chạy thử Zone & Lịch tưới</option>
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
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} — {p.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Zone áp dụng
          </label>
          <select
            name="zoneId"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">-- Toàn dự án --</option>
            {projectZones.map((z) => (
              <option key={z.id} value={z.id}>
                {z.zoneCode} — {z.zoneName}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Đại diện TVGS / CĐT ký duyệt
          </label>
          <input
            name="signedByClientName"
            placeholder="Để trống nếu mới Trình duyệt"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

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

        {formType === "PRESSURE_TEST" && (
          <>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Áp suất thử (bar)
              </label>
              <input
                name="testPressureBar"
                type="number"
                step="any"
                defaultValue="7.5"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Thời gian giữ áp (phút)
              </label>
              <input
                name="durationMinutes"
                type="number"
                defaultValue="60"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Kết quả thử áp *
              </label>
              <select
                name="result"
                defaultValue="ĐẠT"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="ĐẠT">ĐẠT</option>
                <option value="KHÔNG ĐẠT">KHÔNG ĐẠT</option>
              </select>
            </div>
          </>
        )}

        {formType === "COMMISSIONING" && (
          <>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Lưu lượng đo thực tế (m³/h)
              </label>
              <input
                name="measuredFlowM3h"
                type="number"
                step="any"
                defaultValue="4.8"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Lịch tưới cài đặt trên Tủ
              </label>
              <input
                name="controllerProgram"
                defaultValue="05:30 sáng & 17:30 chiều — 12 phút"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Kết quả kiểm tra độ phủ
              </label>
              <input
                name="coverageCheck"
                defaultValue="Đạt độ phủ > 95%"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </>
        )}
      </div>

      <div className="mt-4 flex justify-end">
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
