"use client";

import { useState, useTransition } from "react";
import { Plus } from "lucide-react";
import {
  createBoqLineAction,
  createContractAction,
  createMilestoneAction,
  createProjectTaskAction,
  createSubcontractOrderAction,
  createVariationOrderAction,
  createZoneAction,
  recordSubcontractProgressAction,
} from "@/app/project-actions";
import { formatVnd } from "@/lib/format";

function useActionRunner(onDone?: () => void) {
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const submit =
    (action: (fd: FormData) => Promise<{ ok: boolean; error?: string }>) =>
    (formData: FormData) => {
      setError(null);
      startTransition(async () => {
        const res = await action(formData);
        if (!res.ok) {
          setError(res.error ?? "Có lỗi xảy ra");
        } else if (onDone) {
          onDone();
        }
      });
    };

  return { error, isPending, submit };
}

export function AddZoneForm({ projectId }: { projectId: string }) {
  const [open, setOpen] = useState(false);
  const { error, isPending, submit } = useActionRunner(() => setOpen(false));

  return (
    <div className="mb-4">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
      >
        <Plus className="h-3.5 w-3.5" />
        <span>Thêm Zone / Lô tưới</span>
      </button>

      {open && (
        <form
          action={submit(createZoneAction)}
          className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-4"
        >
          <input type="hidden" name="projectId" value={projectId} />
          {error && (
            <p className="mb-2 rounded bg-rose-50 px-2.5 py-1.5 text-xs text-rose-700">
              {error}
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
            <input
              name="zoneCode"
              required
              placeholder="Mã Zone (VD: Z03)"
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
            />
            <input
              name="zoneName"
              required
              placeholder="Tên khu vực tưới *"
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs sm:col-span-2"
            />
            <select
              name="emitterType"
              defaultValue="SPRAY"
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
            >
              <option value="SPRAY">Spray Pop-up</option>
              <option value="ROTOR">Rotor sân lớn</option>
              <option value="DRIP_LINE">Dây nhỏ giọt</option>
              <option value="MICRO_SPRINKLER">Béc bù áp NN</option>
              <option value="BUBBLER">Bubbler gốc cây</option>
            </select>
            <input
              name="areaM2"
              type="number"
              placeholder="Diện tích (m²)"
              defaultValue="300"
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
            />
            <input
              name="designFlowM3h"
              type="number"
              step="0.1"
              placeholder="Lưu lượng (m³/h)"
              defaultValue="3.5"
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
            />
            <input
              name="workingPressureBar"
              type="number"
              step="0.1"
              placeholder="Áp suất (bar)"
              defaultValue="2.1"
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
            />
            <input
              name="valveSize"
              placeholder="Cỡ van (VD: Ø34)"
              defaultValue="Ø34"
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
            />
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded border border-slate-200 bg-white px-3 py-1 text-xs"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="rounded bg-emerald-600 px-3 py-1 text-xs font-semibold text-white"
            >
              {isPending ? "Đang lưu..." : "Lưu Zone"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

export function AddBoqLineForm({
  projectId,
  zones,
  catalogItems,
}: {
  projectId: string;
  zones: Array<{ id: string; zoneCode: string; zoneName: string }>;
  catalogItems: Array<{
    id: string;
    sku: string;
    name: string;
    baseUom: string;
    listPrice: number;
    itemType: string;
  }>;
}) {
  const [open, setOpen] = useState(false);
  const { error, isPending, submit } = useActionRunner(() => setOpen(false));

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
      >
        <Plus className="h-3.5 w-3.5" />
        <span>Thêm Hạng mục / Vật tư vào BOQ</span>
      </button>

      {open && (
        <form
          action={submit(createBoqLineAction)}
          className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-4"
        >
          <input type="hidden" name="projectId" value={projectId} />
          {error && (
            <p className="mb-2 rounded bg-rose-50 px-2.5 py-1.5 text-xs text-rose-700">
              {error}
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600">
                Nhóm hạng mục WBS *
              </label>
              <input
                name="sectionTitle"
                required
                defaultValue="Thiết Bị Đầu Tưới & Dây Nhỏ Giọt Theo Zone"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600">
                Vật tư / Bộ Kit *
              </label>
              <select
                name="itemId"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              >
                {catalogItems.map((it) => (
                  <option key={it.id} value={it.id}>
                    {it.sku} — {it.name} ({it.baseUom} • {formatVnd(it.listPrice)})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600">
                Zone áp dụng
              </label>
              <select
                name="zoneId"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              >
                <option value="">-- Dùng chung toàn dự án --</option>
                {zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.zoneCode} — {z.zoneName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600">
                Số lượng dự toán *
              </label>
              <input
                name="qty"
                type="number"
                step="0.1"
                min="0.1"
                defaultValue="10"
                required
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600">
                % Hao hụt (0 - 50)
              </label>
              <input
                name="wastagePct"
                type="number"
                step="1"
                min="0"
                max="50"
                defaultValue="5"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600">
                Đơn giá chào bán (trống = giá niêm yết)
              </label>
              <input
                name="unitSellPrice"
                type="number"
                placeholder="Tự lấy giá niêm yết"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
            </div>
          </div>

          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded border border-slate-200 bg-white px-3 py-1 text-xs"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="rounded bg-emerald-600 px-3 py-1 text-xs font-semibold text-white"
            >
              {isPending ? "Đang thêm..." : "Thêm vào BOQ"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

export function CreateContractForm({
  projectId,
  suggestedValue,
}: {
  projectId: string;
  suggestedValue: number;
}) {
  const [open, setOpen] = useState(false);
  const { error, isPending, submit } = useActionRunner(() => setOpen(false));

  return (
    <div className="rounded-xl border border-dashed border-emerald-300 bg-emerald-50/40 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Dự án chưa có Hợp đồng chính thức
          </h3>
          <p className="text-xs text-slate-600">
            Khởi tạo Hợp đồng sẽ tự tạo 3 mốc thanh toán chuẩn MEPF và 6 trần ngân sách kiểm soát chi phí.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Lập Hợp đồng Mới</span>
        </button>
      </div>

      {open && (
        <form action={submit(createContractAction)} className="mt-4 grid gap-3 sm:grid-cols-3">
          <input type="hidden" name="projectId" value={projectId} />
          {error && (
            <p className="col-span-full rounded bg-rose-50 px-3 py-1.5 text-xs text-rose-700">
              {error}
            </p>
          )}
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-700">
              Số Hợp đồng *
            </label>
            <input
              name="contractNo"
              required
              defaultValue={`HĐ-2026-${Date.now().toString().slice(-3)}`}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-700">
              Giá trị Hợp đồng (VNĐ) *
            </label>
            <input
              name="originalValue"
              type="number"
              required
              defaultValue={suggestedValue > 0 ? suggestedValue : 250000000}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-700">
                Giữ lại BH (%)
              </label>
              <input
                name="retentionPct"
                type="number"
                defaultValue="5"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-700">
                Bảo hành (tháng)
              </label>
              <input
                name="warrantyMonths"
                type="number"
                defaultValue="12"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
            </div>
          </div>
          <div className="col-span-full flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded border border-slate-200 bg-white px-3 py-1.5 text-xs"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="rounded bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white"
            >
              {isPending ? "Đang tạo..." : "Ký & Khởi tạo Hợp đồng"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

export function ContractSubForms({
  projectId,
  contractId,
}: {
  projectId: string;
  contractId: string;
}) {
  const [mode, setMode] = useState<"NONE" | "MILESTONE" | "VO">("NONE");
  const { error, isPending, submit } = useActionRunner(() => setMode("NONE"));

  return (
    <div className="mt-3 space-y-3 border-t border-slate-100 pt-3">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setMode((m) => (m === "MILESTONE" ? "NONE" : "MILESTONE"))}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          + Thêm Mốc Thanh toán
        </button>
        <button
          type="button"
          onClick={() => setMode((m) => (m === "VO" ? "NONE" : "VO"))}
          className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100"
        >
          + Lập Phụ lục Phát sinh (VO)
        </button>
      </div>

      {error && (
        <p className="rounded bg-rose-50 px-3 py-1.5 text-xs text-rose-700">
          {error}
        </p>
      )}

      {mode === "MILESTONE" && (
        <form
          action={submit(createMilestoneAction)}
          className="grid gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-4"
        >
          <input type="hidden" name="projectId" value={projectId} />
          <input type="hidden" name="contractId" value={contractId} />
          <input
            name="milestoneName"
            required
            placeholder="Tên đợt thanh toán *"
            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-2"
          />
          <input
            name="percentage"
            type="number"
            step="1"
            min="1"
            max="100"
            defaultValue="10"
            required
            placeholder="% HĐ"
            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          />
          <select
            name="triggerCondition"
            defaultValue="ON_HANDOVER"
            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="ON_SIGN">Khi ký HĐ</option>
            <option value="ON_DELIVERY">Giao vật tư</option>
            <option value="ON_PRESSURE_TEST">Thử áp xong</option>
            <option value="ON_HANDOVER">Bàn giao</option>
            <option value="AFTER_WARRANTY">Hết bảo hành</option>
          </select>
          <div className="col-span-full flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setMode("NONE")}
              className="rounded border border-slate-200 bg-white px-3 py-1 text-xs"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="rounded bg-slate-900 px-3 py-1 text-xs font-semibold text-white"
            >
              Lưu Mốc
            </button>
          </div>
        </form>
      )}

      {mode === "VO" && (
        <form
          action={submit(createVariationOrderAction)}
          className="grid gap-3 rounded-lg bg-amber-50/60 p-3 sm:grid-cols-3"
        >
          <input type="hidden" name="projectId" value={projectId} />
          <input type="hidden" name="contractId" value={contractId} />
          <select
            name="reason"
            defaultValue="CLIENT_CHANGE"
            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="CLIENT_CHANGE">Chủ đầu tư thay đổi thiết kế</option>
            <option value="SITE_CONDITION">Điều kiện mặt bằng thực tế</option>
            <option value="TECH_ADJUSTMENT">Điều chỉnh kỹ thuật thủy lực</option>
          </select>
          <input
            name="description"
            required
            placeholder="Nội dung phát sinh VO *"
            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-2"
          />
          <input
            name="costDelta"
            type="number"
            defaultValue="5000000"
            placeholder="Giá vốn tăng/giảm (VNĐ)"
            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          />
          <input
            name="sellDelta"
            type="number"
            defaultValue="8000000"
            placeholder="Giá bán tăng/giảm (VNĐ)"
            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          />
          <input
            name="daysExtension"
            type="number"
            defaultValue="2"
            placeholder="Gia hạn (ngày)"
            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          />
          <div className="col-span-full flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setMode("NONE")}
              className="rounded border border-slate-200 bg-white px-3 py-1 text-xs"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="rounded bg-amber-600 px-3 py-1 text-xs font-semibold text-white"
            >
              Duyệt VO & Cộng Hợp đồng
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

export function SubcontractAndTaskForms({
  projectId,
  zones,
  subcontractors,
  subcontractOrders,
}: {
  projectId: string;
  zones: Array<{ id: string; zoneCode: string; zoneName: string }>;
  subcontractors: Array<{ id: string; code: string; name: string }>;
  subcontractOrders: Array<{ id: string; orderNo: string; scopeDescription: string }>;
}) {
  const [mode, setMode] = useState<"NONE" | "TASK" | "SUB_ORDER" | "SUB_PAY">("NONE");
  const { error, isPending, submit } = useActionRunner(() => setMode("NONE"));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setMode((m) => (m === "TASK" ? "NONE" : "TASK"))}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          + Thêm Đầu việc Tiến độ (WBS)
        </button>
        <button
          type="button"
          onClick={() => setMode((m) => (m === "SUB_ORDER" ? "NONE" : "SUB_ORDER"))}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          + Giao khoán Đội thi công
        </button>
        {subcontractOrders.length > 0 && (
          <button
            type="button"
            onClick={() => setMode((m) => (m === "SUB_PAY" ? "NONE" : "SUB_PAY"))}
            className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
          >
            + Nghiệm thu & Chi tiền Đội khoán
          </button>
        )}
      </div>

      {error && (
        <p className="rounded bg-rose-50 px-3 py-1.5 text-xs text-rose-700">
          {error}
        </p>
      )}

      {mode === "TASK" && (
        <form
          action={submit(createProjectTaskAction)}
          className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-4"
        >
          <input type="hidden" name="projectId" value={projectId} />
          <select
            name="phaseCode"
            defaultValue="P2_MAIN_PUMP"
            className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
          >
            <option value="P1_PREP">1. Chuẩn bị & Định vị</option>
            <option value="P2_MAIN_PUMP">2. Trục chính & Trạm bơm</option>
            <option value="P3_LATERAL_VALVE">3. Ống nhánh & Van</option>
            <option value="P4_PRESSURE_TEST">4. Thử áp đường ống</option>
            <option value="P5_EMITTER_CTRL">5. Đầu tưới & Tủ điện</option>
            <option value="P6_COMMISSION">6. Chạy thử & Bàn giao</option>
          </select>
          <input
            name="title"
            required
            placeholder="Tên đầu việc tiến độ *"
            className="rounded border border-slate-300 px-2.5 py-1.5 text-xs sm:col-span-2"
          />
          <select
            name="zoneId"
            className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
          >
            <option value="">-- Toàn dự án --</option>
            {zones.map((z) => (
              <option key={z.id} value={z.id}>
                {z.zoneCode}
              </option>
            ))}
          </select>
          <input
            name="targetQty"
            type="number"
            min="1"
            defaultValue="100"
            required
            placeholder="SL Mục tiêu"
            className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
          />
          <select
            name="uom"
            defaultValue="m"
            className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
          >
            <option value="m">m</option>
            <option value="bộ">bộ</option>
            <option value="cụm">cụm</option>
            <option value="tuyến">tuyến</option>
          </select>
          <div className="sm:col-span-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setMode("NONE")}
              className="rounded border border-slate-200 px-3 py-1 text-xs"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="rounded bg-emerald-600 px-3 py-1 text-xs font-semibold text-white"
            >
              Lưu Đầu việc
            </button>
          </div>
        </form>
      )}

      {mode === "SUB_ORDER" && (
        <form
          action={submit(createSubcontractOrderAction)}
          className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-4"
        >
          <input type="hidden" name="projectId" value={projectId} />
          <select
            name="subcontractorId"
            className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
          >
            {subcontractors.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} — {s.name}
              </option>
            ))}
          </select>
          <input
            name="scopeDescription"
            required
            placeholder="Phạm vi công việc giao khoán *"
            className="rounded border border-slate-300 px-2.5 py-1.5 text-xs sm:col-span-2"
          />
          <select
            name="pricingMode"
            defaultValue="UNIT_RATE"
            className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
          >
            <option value="UNIT_RATE">Khoán theo đơn giá</option>
            <option value="LUMP_SUM">Khoán trọn gói</option>
          </select>
          <input
            name="contractAmount"
            type="number"
            step="500000"
            defaultValue="10000000"
            required
            placeholder="Giá trị khoán (VNĐ)"
            className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
          />
          <div className="sm:col-span-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setMode("NONE")}
              className="rounded border border-slate-200 px-3 py-1 text-xs"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="rounded bg-emerald-600 px-3 py-1 text-xs font-semibold text-white"
            >
              Tạo Hợp đồng Khoán
            </button>
          </div>
        </form>
      )}

      {mode === "SUB_PAY" && (
        <form
          action={submit(recordSubcontractProgressAction)}
          className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-4"
        >
          <input type="hidden" name="projectId" value={projectId} />
          <select
            name="subcontractOrderId"
            className="rounded border border-slate-300 px-2.5 py-1.5 text-xs sm:col-span-2"
          >
            {subcontractOrders.map((o) => (
              <option key={o.id} value={o.id}>
                {o.orderNo} — {o.scopeDescription}
              </option>
            ))}
          </select>
          <input
            name="workDonePct"
            type="number"
            min="1"
            max="100"
            defaultValue="40"
            placeholder="% Hoàn thành"
            className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
          />
          <input
            name="certifiedAmount"
            type="number"
            step="100000"
            defaultValue="5000000"
            placeholder="Giá trị nghiệm thu (VNĐ)"
            className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
          />
          <div className="col-span-full flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setMode("NONE")}
              className="rounded border border-slate-200 px-3 py-1 text-xs"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="rounded bg-slate-900 px-3 py-1 text-xs font-semibold text-white"
            >
              Nghiệm thu & Chi tiền (Giữ 5% BH)
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
