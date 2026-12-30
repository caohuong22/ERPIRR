"use client";

import { useState, useTransition } from "react";
import { Plus, UserPlus, Users, Wallet, Wrench } from "lucide-react";
import {
  createLaborSettlementAction,
  createSubcontractorAction,
  createWorkItemCatalogAction,
  createWorkerAction,
} from "@/app/workforce-actions";

interface WorkforceFormsProps {
  projects: Array<{ id: string; code: string; name: string }>;
  workers: Array<{ id: string; code: string; fullName: string; workerType: string }>;
  canManageWorkers?: boolean;
  canCreateSub?: boolean;
  canCreateWorkItem?: boolean;
}

export function WorkforceForms({
  projects,
  workers,
  canManageWorkers = false,
  canCreateSub = false,
  canCreateWorkItem = false,
}: WorkforceFormsProps) {
  const [activeForm, setActiveForm] = useState<
    "NONE" | "WORKER" | "SETTLEMENT" | "SUBCONTRACTOR" | "WORK_ITEM"
  >("NONE");
  const [workerType, setWorkerType] = useState<"INTERNAL_TECH" | "DAILY_CASUAL">(
    "INTERNAL_TECH"
  );
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(
    null
  );
  const [isPending, startTransition] = useTransition();

  const toggle = (target: typeof activeForm) => {
    setFeedback(null);
    setActiveForm((prev) => (prev === target ? "NONE" : target));
  };

  function runAction(
    action: (fd: FormData) => Promise<{ ok: boolean; error?: string }>,
    successMsg: string
  ) {
    return (formData: FormData) => {
      setFeedback(null);
      startTransition(async () => {
        const res = await action(formData);
        if (!res.ok) {
          setFeedback({ ok: false, text: res.error ?? "Có lỗi xảy ra" });
        } else {
          setFeedback({ ok: true, text: successMsg });
          setActiveForm("NONE");
        }
      });
    };
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-2.5 shadow-xs">
        {canManageWorkers && (
          <button
            type="button"
            onClick={() => toggle("WORKER")}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <UserPlus className="h-4 w-4" />
            <span>+ Thêm nhân công</span>
          </button>
        )}

        {canManageWorkers && (
          <button
            type="button"
            onClick={() => toggle("SETTLEMENT")}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
          >
            <Wallet className="h-4 w-4" />
            <span>+ Tạm ứng / Chi lương</span>
          </button>
        )}

        {canCreateSub && (
          <button
            type="button"
            onClick={() => toggle("SUBCONTRACTOR")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Users className="h-4 w-4" />
            <span>+ Thêm thầu phụ</span>
          </button>
        )}

        {canCreateWorkItem && (
          <button
            type="button"
            onClick={() => toggle("WORK_ITEM")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Wrench className="h-4 w-4" />
            <span>+ Thêm công tác</span>
          </button>
        )}
      </div>

      {feedback && (
        <div
          className={`rounded-lg px-4 py-2.5 text-xs font-medium ${
            feedback.ok
              ? "bg-emerald-50 text-emerald-800"
              : "bg-rose-50 text-rose-700"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {activeForm === "WORKER" && (
        <form
          action={runAction(
            createWorkerAction,
            "Đã thêm nhân công mới vào danh sách chấm công & phân bổ lương!"
          )}
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
        >
          <h3 className="mb-3 text-sm font-semibold text-slate-900">
            Thêm Nhân công / Kỹ thuật viên Mới
          </h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Họ và tên *
              </label>
              <input
                name="fullName"
                required
                placeholder="VD: Phạm Văn Cường"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Nhóm nhân công *
              </label>
              <select
                name="workerType"
                value={workerType}
                onChange={(e) =>
                  setWorkerType(e.target.value as "INTERNAL_TECH" | "DAILY_CASUAL")
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="INTERNAL_TECH">Kỹ thuật / Thợ Nội bộ</option>
                <option value="DAILY_CASUAL">Thợ thời vụ / Công nhật</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Cấp bậc tay nghề
              </label>
              <select
                name="skillLevel"
                defaultValue="WORKER"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="LEAD">Tổ trưởng / CHT</option>
                <option value="WORKER">Thợ chính</option>
                <option value="HELPER">Thợ phụ / Đào rãnh</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Số điện thoại
              </label>
              <input
                name="phone"
                placeholder="09xx xxx xxx"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            {workerType === "INTERNAL_TECH" ? (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Lương tháng cơ bản (VNĐ/26 công)
                </label>
                <input
                  name="monthlyBaseSalary"
                  type="number"
                  step="1"
                  defaultValue="13000000"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input type="hidden" name="dailyWageRate" value="0" />
              </div>
            ) : (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Đơn giá công nhật (VNĐ/ngày)
                </label>
                <input
                  name="dailyWageRate"
                  type="number"
                  step="1"
                  defaultValue="420000"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input type="hidden" name="monthlyBaseSalary" value="0" />
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Phụ cấp công trình mặc định (VNĐ/ngày)
              </label>
              <input
                name="defaultSiteAllowance"
                type="number"
                step="1"
                defaultValue="100000"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Số hợp đồng lao động
              </label>
              <input
                name="contractNo"
                placeholder="VD: HĐLĐ-2026-001"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Loại hợp đồng
              </label>
              <select
                name="contractType"
                defaultValue="INDEFINITE"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="PROBATION">Thử việc</option>
                <option value="FIXED">Xác định thời hạn</option>
                <option value="INDEFINITE">Không xác định thời hạn</option>
                <option value="SEASONAL">Thời vụ</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Lương đóng BHXH (VNĐ/tháng)
              </label>
              <input
                name="insuranceSalary"
                type="number"
                min={0}
                step="1"
                defaultValue="0"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Người phụ thuộc (TNCN)
              </label>
              <input
                name="dependentCount"
                type="number"
                min={0}
                max={20}
                step="1"
                defaultValue="0"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setActiveForm("NONE")}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              {isPending ? "Đang lưu..." : "Lưu Nhân công"}
            </button>
          </div>
        </form>
      )}

      {activeForm === "SETTLEMENT" && (
        <form
          action={runAction(
            createLaborSettlementAction,
            "Đã lập phiếu chi lương/tạm ứng và cập nhật dòng tiền dự án!"
          )}
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
        >
          <h3 className="mb-3 text-sm font-semibold text-slate-900">
            Lập Phiếu Tạm ứng / Thanh toán Lương công nhật & Phụ cấp
          </h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Dự án chịu chi phí *
              </label>
              <select
                name="projectId"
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
                Nhân công *
              </label>
              <select
                name="workerId"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {workers.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.code} — {w.fullName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Loại chi *
              </label>
              <select
                name="txType"
                defaultValue="WEEKLY_PAYOUT"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="ADVANCE">Tạm ứng công trình</option>
                <option value="WEEKLY_PAYOUT">Thanh toán công nhật tuần</option>
                <option value="ALLOWANCE_CLAIM">Chi trả phụ cấp đi tỉnh</option>
                <option value="MONTHLY_ALLOCATION">Phân bổ lương tháng</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Tổng tiền kỳ này (VNĐ) *
              </label>
              <input
                name="grossAmount"
                type="number"
                step="1"
                defaultValue="2000000"
                required
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Khấu trừ tạm ứng cũ
              </label>
              <input
                name="deductedAdvanceAmount"
                type="number"
                step="1"
                defaultValue="0"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setActiveForm("NONE")}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
            >
              {isPending ? "Đang chi..." : "Xác nhận Chi & Ghi Sổ Dòng tiền"}
            </button>
          </div>
        </form>
      )}

      {activeForm === "SUBCONTRACTOR" && (
        <form
          action={runAction(
            createSubcontractorAction,
            "Đã thêm Đội thi công / Thầu phụ mới!"
          )}
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
        >
          <h3 className="mb-3 text-sm font-semibold text-slate-900">
            Thêm Đội thi công / Thầu phụ Giao khoán
          </h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Tên đội / Thầu phụ *
              </label>
              <input
                name="name"
                required
                placeholder="VD: Đội lắp ống & bơm Minh Phát"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Chuyên môn chính *
              </label>
              <select
                name="specialty"
                defaultValue="PIPING"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="EXCAVATION">Đào rãnh & Lấp đất</option>
                <option value="PIPING">Lắp đặt Ống & Đầu tưới</option>
                <option value="ELECTRICAL_PUMP">Trạm bơm & Tủ điện</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Số điện thoại
              </label>
              <input
                name="phone"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Tài khoản ngân hàng
              </label>
              <input
                name="bankAccount"
                placeholder="Ngân hàng - Số TK"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setActiveForm("NONE")}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white"
            >
              Lưu Đội thi công
            </button>
          </div>
        </form>
      )}

      {activeForm === "WORK_ITEM" && (
        <form
          action={runAction(
            createWorkItemCatalogAction,
            "Đã thêm đầu việc công tác chuẩn vào thư viện!"
          )}
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
        >
          <h3 className="mb-3 text-sm font-semibold text-slate-900">
            Thêm Đầu việc Công tác Thi công Chuẩn
          </h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Mã công tác *
              </label>
              <input
                name="code"
                required
                placeholder="VD: CT-CHAMPHAN"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Tên công tác *
              </label>
              <input
                name="name"
                required
                placeholder="VD: Lắp đặt bộ châm phân Venturi"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Đơn vị tính *
              </label>
              <select
                name="uom"
                defaultValue="bộ"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="m">m</option>
                <option value="bộ">bộ</option>
                <option value="cụm">cụm</option>
                <option value="điểm">điểm</option>
                <option value="tuyến">tuyến</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Đơn giá khoán mặc định (VNĐ)
              </label>
              <input
                name="defaultPieceRate"
                type="number"
                step="1"
                defaultValue="150000"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setActiveForm("NONE")}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Lưu Công tác</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
