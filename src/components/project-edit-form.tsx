"use client";

import { useEffect, useState, useTransition } from "react";
import { Pencil, X } from "lucide-react";
import { updateProjectAction } from "@/app/actions";

export interface ProjectEditData {
  id: string;
  code: string;
  name: string;
  customerId: string;
  segment: string;
  status: string;
  provinceCode: number | null;
  communeCode: number | null;
  siteAddress: string | null;
  addressDetail: string | null;
  lat: number | null;
  lng: number | null;
  siteRadiusM: number;
  totalAreaM2: number;
  pmName: string | null;
  designEngineerName: string | null;
  startDate: string | null;
  targetEndDate: string | null;
}

export interface ProjectEditCustomerOption {
  id: string;
  code: string;
  name: string;
}

export interface ProjectEditProvinceOption {
  code: number;
  name: string;
  shortCode: string;
  divisionType: string | null;
}

interface CommuneOption {
  code: number;
  name: string;
  divisionType: string | null;
}

const STATUS_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "LEAD", label: "Tiềm năng" },
  { value: "SURVEYING", label: "Đang khảo sát" },
  { value: "QUOTING", label: "Đang báo giá" },
  { value: "SIGNED", label: "Đã ký HĐ" },
  { value: "EXECUTING", label: "Đang thi công" },
  { value: "COMMISSIONING", label: "Chạy thử Zone" },
  { value: "HANDED_OVER", label: "Đã bàn giao" },
  { value: "WARRANTY", label: "Đang bảo hành" },
  { value: "CLOSED", label: "Đã đóng" },
  { value: "CANCELLED", label: "Đã hủy" },
];

export function ProjectEditForm({
  project,
  customers,
  provinces,
  size = "md",
}: {
  project: ProjectEditData;
  customers: ProjectEditCustomerOption[];
  provinces: ProjectEditProvinceOption[];
  size?: "sm" | "md";
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [provinceCode, setProvinceCode] = useState(
    project.provinceCode != null ? String(project.provinceCode) : (provinces[0] ? String(provinces[0].code) : "")
  );
  const [communeCode, setCommuneCode] = useState(project.communeCode != null ? String(project.communeCode) : "");
  const [communes, setCommunes] = useState<CommuneOption[]>([]);

  useEffect(() => {
    if (!open || !provinceCode) {
      setCommunes([]);
      return;
    }
    let cancelled = false;
    fetch(`/api/geo/communes?provinceCode=${provinceCode}`)
      .then((r) => r.json())
      .then((data: { communes?: CommuneOption[] }) => {
        if (cancelled) return;
        const list = data.communes ?? [];
        setCommunes(list);
        setCommuneCode((prev) => {
          const isInitialProvince =
            project.provinceCode != null && String(project.provinceCode) === provinceCode;
          const preferred =
            isInitialProvince && project.communeCode != null ? String(project.communeCode) : prev;
          if (preferred && list.some((c) => String(c.code) === preferred)) return preferred;
          return list[0] ? String(list[0].code) : "";
        });
      })
      .catch(() => {
        if (!cancelled) setCommunes([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, provinceCode, project.provinceCode, project.communeCode]);

  function openModal() {
    setProvinceCode(
      project.provinceCode != null ? String(project.provinceCode) : (provinces[0] ? String(provinces[0].code) : "")
    );
    setCommuneCode(project.communeCode != null ? String(project.communeCode) : "");
    setError(null);
    setOpen(true);
  }

  function closeModal() {
    setOpen(false);
    setError(null);
  }

  function handleSubmit(formData: FormData) {
    setError(null);
    startTransition(async () => {
      const res = await updateProjectAction(formData);
      if (!res.ok) {
        setError(res.error ?? "Không thể cập nhật dự án");
        return;
      }
      setOpen(false);
    });
  }

  const triggerClass =
    size === "sm"
      ? "inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
      : "inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50";

  return (
    <>
      <button type="button" onClick={openModal} className={triggerClass}>
        <Pencil className={size === "sm" ? "h-3 w-3" : "h-4 w-4"} />
        <span>Sửa dự án</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Sửa thông tin dự án"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeModal();
          }}
        >
          <form
            action={handleSubmit}
            className="my-6 w-full max-w-3xl rounded-xl bg-white p-5 shadow-xl"
          >
            <input type="hidden" name="id" value={project.id} />
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Sửa thông tin dự án</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Mã dự án <span className="font-mono font-semibold text-emerald-700">{project.code}</span> (không đổi)
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Đóng"
                className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {error && (
              <p className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {error}
              </p>
            )}

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Tên dự án *
                </label>
                <input
                  name="name"
                  required
                  minLength={3}
                  defaultValue={project.name}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Trạng thái *
                </label>
                <select
                  name="status"
                  defaultValue={project.status}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                >
                  {STATUS_OPTIONS.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Phân khúc *
                </label>
                <select
                  name="segment"
                  defaultValue={project.segment}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                >
                  <option value="LANDSCAPE">Tưới Cảnh quan</option>
                  <option value="AGRICULTURE">Tưới Nông nghiệp</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Khách hàng / Chủ đầu tư *
                </label>
                <select
                  name="customerId"
                  required
                  defaultValue={project.customerId}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                >
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Diện tích (m²)
                </label>
                <input
                  name="totalAreaM2"
                  type="number"
                  min="0"
                  step="1"
                  defaultValue={project.totalAreaM2}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Tỉnh / Thành phố mới *
                </label>
                <select
                  name="provinceCode"
                  required
                  value={provinceCode}
                  onChange={(e) => {
                    setCommuneCode("");
                    setProvinceCode(e.target.value);
                  }}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                >
                  {provinces.map((p) => (
                    <option key={p.code} value={p.code}>
                      {p.shortCode} — {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Xã / Phường / Đặc khu *
                </label>
                <select
                  name="communeCode"
                  required
                  value={communeCode}
                  onChange={(e) => setCommuneCode(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                >
                  {communes.length === 0 && <option value="">Đang tải...</option>}
                  {communes.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2 lg:col-span-3">
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Địa chỉ chi tiết (Số nhà / Đường / KCN / KĐT)
                </label>
                <input
                  name="addressDetail"
                  defaultValue={project.addressDetail ?? ""}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Vĩ độ GPS (Lat)
                </label>
                <input
                  name="lat"
                  type="number"
                  step="0.000001"
                  defaultValue={project.lat ?? ""}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Kinh độ GPS (Lng)
                </label>
                <input
                  name="lng"
                  type="number"
                  step="0.000001"
                  defaultValue={project.lng ?? ""}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Bán kính công trình (m)
                </label>
                <input
                  name="siteRadiusM"
                  type="number"
                  min="0"
                  step="50"
                  defaultValue={project.siteRadiusM}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Chỉ huy trưởng (PM)
                </label>
                <input
                  name="pmName"
                  defaultValue={project.pmName ?? ""}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Kỹ sư thiết kế
                </label>
                <input
                  name="designEngineerName"
                  defaultValue={project.designEngineerName ?? ""}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Ngày bắt đầu
                </label>
                <input
                  name="startDate"
                  type="date"
                  defaultValue={project.startDate ?? ""}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Mục tiêu hoàn thành
                </label>
                <input
                  name="targetEndDate"
                  type="date"
                  defaultValue={project.targetEndDate ?? ""}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-3">
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Địa chỉ hiển thị cũ (tùy chọn, giữ tương thích)
                </label>
                <input
                  name="siteAddress"
                  defaultValue={project.siteAddress ?? ""}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={closeModal}
                className="rounded-lg border border-slate-200 px-3.5 py-2 text-sm"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {isPending ? "Đang lưu..." : "Lưu thay đổi"}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
