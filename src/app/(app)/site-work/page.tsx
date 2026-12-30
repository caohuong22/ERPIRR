import {
  approveDailySiteReportAction,
  deleteDailySiteReportAction,
  rejectDailySiteReportAction,
  reopenDailySiteReportAction,
} from "@/app/actions";
import { ActionButton } from "@/components/edit-modal";
import { DsrForm } from "@/components/dsr-form";
import { PayrollLockControls } from "@/components/payroll-lock-controls";
import { StatusBadge } from "@/components/status-badge";
import { TimesheetsGrid, type TimesheetGridRow } from "@/components/timesheet-grid";
import { InlineActionButton } from "@/components/wallet-inline-actions";
import { getSession } from "@/lib/auth";
import { formatDateVi, formatNumber, formatVnd } from "@/lib/format";
import { getAccessibleProjectIds } from "@/lib/project-access";
import { getSiteWorkWorkspace } from "@/lib/queries/erp-queries";

export const dynamic = "force-dynamic";

const SHIFT_LABELS: Record<string, string> = {
  FULL_DAY: "Cả ngày",
  MORNING: "Ca sáng",
  AFTERNOON: "Ca chiều",
};

export default async function SiteWorkPage() {
  const session = await getSession();
  const accessibleProjectIds = session ? await getAccessibleProjectIds(session.user) : null;
  const data = await getSiteWorkWorkspace(accessibleProjectIds);
  const role = session?.user.role ?? "";
  const canApproveDsr = role === "DIRECTOR" || role === "PM_SITE";
  const canLockPayroll = role === "DIRECTOR" || role === "ACCOUNTING";
  const canUnlockPayroll = role === "DIRECTOR";
  const now = new Date();
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

  const timesheetRows: TimesheetGridRow[] = data.timesheets.map((t) => ({
    id: t.id,
    workDate: t.workDate.toISOString(),
    dsrReportNo: t.dsr?.reportNo ?? null,
    projectCode: t.project.code,
    projectName: t.project.name,
    workerCode: t.worker.code,
    workerName: t.worker.fullName,
    workerType: t.worker.workerType,
    shift: t.shift,
    workUnits: t.workUnits,
    overtimeHours: t.overtimeHours,
    siteAllowanceAmount: t.siteAllowanceAmount,
    computedLaborCost: t.computedLaborCost,
    note: t.assignedWorkNote,
    approvedBy: t.approvedBy,
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Quản lý Thi công Hàng ngày & Nhân công (DSR)
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Ghi nhận sản lượng công tác theo Zone, chấm công thợ nội bộ/công nhật và đẩy thẳng chi phí về P&L dự án.
        </p>
      </div>

      <DsrForm
        projects={data.projects}
        tasks={data.tasks}
        zones={data.zones}
        workItems={data.workItems}
        workers={data.workers}
      />

      <PayrollLockControls
        locks={data.payrollLocks.map((lock) => ({
          period: lock.period,
          lockedBy: lock.lockedBy,
          lockedAt: lock.lockedAt.toISOString(),
          note: lock.note,
        }))}
        defaultPeriod={currentMonth}
        canLock={canLockPayroll}
        canUnlock={canUnlockPayroll}
      />

      <section className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Bảng chấm công V3 ({data.timesheets.length} lượt gần nhất)
            </h2>
            <p className="text-xs text-slate-500">
              Chấm công nhiều thợ/ca theo DSR — lọc, gom nhóm, xuất Excel hoặc tải bảng công tháng chính thức bên dưới.
            </p>
          </div>
          <form
            action="/api/timesheets/export"
            method="get"
            className="flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-white p-3 text-xs shadow-xs"
          >
            <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-600">
              Tháng
              <input
                type="month"
                name="month"
                defaultValue={currentMonth}
                className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
              />
            </label>
            <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-600">
              Dự án
              <select
                name="projectId"
                defaultValue=""
                className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
              >
                <option value="">Tất cả dự án</option>
                {data.projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="submit"
              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              Xuất Excel bảng công
            </button>
          </form>
        </div>
        <TimesheetsGrid
          rows={timesheetRows}
          canEdit={["DIRECTOR", "ACCOUNTING", "PM_SITE"].includes(role)}
        />
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 className="mb-4 text-base font-semibold text-slate-900">
          Lịch sử Báo cáo Công tác &amp; Chấm công Tại Hiện trường
        </h2>
        <div className="space-y-4">
          {data.reports.map((dsr) => {
            const laborTotal = dsr.timesheets.reduce(
              (s, t) => s + t.computedLaborCost,
              0
            );
            const expenseTotal = dsr.expenses.reduce((s, e) => s + e.amount, 0);
            let photos: string[] = [];
            if (dsr.photosJson) {
              try {
                const parsedPhotos = JSON.parse(dsr.photosJson) as unknown;
                if (Array.isArray(parsedPhotos)) {
                  photos = parsedPhotos.filter((p): p is string => typeof p === "string");
                }
              } catch {
                photos = [];
              }
            }
            return (
              <div
                key={dsr.id}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                  <div>
                    <span className="font-bold text-slate-900">{dsr.reportNo}</span>{" "}
                    <a
                      href={`/print/dsr/${dsr.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="ml-1 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      In DSR
                    </a>{" "}
                    <span className="text-sm text-slate-600">
                      • {dsr.project.code} — {dsr.project.name}
                    </span>
                    <div className="mt-0.5 text-xs text-slate-500">
                      Ngày {formatDateVi(dsr.reportDate)} • Thời tiết: Sáng{" "}
                      {dsr.weatherAm} / Chiều {dsr.weatherPm}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <span className="rounded-md bg-white px-2.5 py-1 font-semibold text-slate-800 shadow-2xs">
                      Nhân công: {formatVnd(laborTotal)}
                    </span>
                    {expenseTotal > 0 && (
                      <span className="rounded-md bg-amber-50 px-2.5 py-1 font-semibold text-amber-800">
                        Chi phí HT: {formatVnd(expenseTotal)}
                      </span>
                    )}
                    <StatusBadge value={dsr.status} />
                    {dsr.status === "SUBMITTED" && canApproveDsr && (
                      <>
                        <InlineActionButton
                          action={approveDailySiteReportAction}
                          fields={{ dsrId: dsr.id }}
                          label="Duyệt DSR"
                        />
                        <ActionButton
                          action={rejectDailySiteReportAction}
                          fields={{ dsrId: dsr.id }}
                          label="Từ chối"
                          confirmText={`Từ chối nhật ký ${dsr.reportNo}? DSR sẽ không được cộng tiến độ/lương/chi phí.`}
                          className="rounded-full border border-amber-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-700 hover:bg-amber-50 disabled:opacity-50"
                        />
                      </>
                    )}
                    {dsr.status === "APPROVED" && role === "DIRECTOR" && (
                      <ActionButton
                        action={reopenDailySiteReportAction}
                        fields={{ dsrId: dsr.id }}
                        label="Hoàn tác duyệt"
                        confirmText={`Hoàn tác duyệt DSR ${dsr.reportNo}? Hệ thống sẽ trả DSR về chờ duyệt, trừ lại tiến độ WBS và tạm loại lương/chi phí khỏi P&L cho tới khi duyệt lại.`}
                        className="rounded-full border border-amber-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-700 hover:bg-amber-50 disabled:opacity-50"
                      />
                    )}
                    {(role === "DIRECTOR" || (role === "PM_SITE" && dsr.status !== "APPROVED")) && (
                      <ActionButton
                        action={deleteDailySiteReportAction}
                        fields={{ dsrId: dsr.id }}
                        label="Xoá DSR"
                        confirmText={`Xoá nhật ký ${dsr.reportNo}? Hệ thống sẽ hoàn tác tiến độ WBS, xoá chấm công & chi phí hiện trường liên quan.`}
                        className="rounded-full border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                      />
                    )}
                  </div>
                </div>
                {(dsr.approvedBy || dsr.rejectReason || dsr.issuesBlockers || photos.length > 0) && (
                  <div className="mt-2 space-y-1.5 rounded-lg bg-white px-3 py-2 text-[11px] text-slate-600">
                    {dsr.approvedBy && (
                      <p>
                        Duyệt bởi: <strong className="text-slate-800">{dsr.approvedBy}</strong>
                        {dsr.approvedAt ? ` · ${formatDateVi(dsr.approvedAt)}` : ""}
                      </p>
                    )}
                    {dsr.rejectReason && (
                      <p className="text-rose-700">Lý do từ chối: {dsr.rejectReason}</p>
                    )}
                    {dsr.issuesBlockers && (
                      <p className="text-amber-800">Vướng mắc: {dsr.issuesBlockers}</p>
                    )}
                    {photos.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-slate-500">Ảnh hiện trường:</span>
                        {photos.map((photo, index) => (
                          <a
                            key={photo}
                            href={`/api/files/${photo}`}
                            target="_blank"
                            rel="noreferrer"
                            className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700 hover:bg-emerald-100"
                          >
                            Ảnh #{index + 1}
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="mt-3 grid gap-4 md:grid-cols-2">
                  <div>
                    <h3 className="mb-1.5 text-xs font-semibold uppercase text-slate-500">
                      Công tác đã thi công
                    </h3>
                    <div className="space-y-1.5">
                      {dsr.workLogs.map((wl) => (
                        <div
                          key={wl.id}
                          className="flex items-center justify-between rounded bg-white px-3 py-1.5 text-xs"
                        >
                          <div>
                            <span className="font-medium text-slate-800">
                              {wl.workTitle}
                            </span>
                            {wl.zone && (
                              <span className="ml-1.5 text-emerald-700">
                                [{wl.zone.zoneCode}]
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-slate-900">
                              +{formatNumber(wl.qtyDoneToday)} {wl.uom}
                            </span>
                            <StatusBadge value={wl.workStatus} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <h3 className="mb-1.5 text-xs font-semibold uppercase text-slate-500">
                      Điểm danh & Phân bổ Lương/Công nhật
                    </h3>
                    <div className="space-y-1.5">
                      {dsr.timesheets.map((ts) => (
                        <div
                          key={ts.id}
                          className="flex items-center justify-between rounded bg-white px-3 py-1.5 text-xs"
                        >
                          <div>
                            <span className="font-medium text-slate-800">
                              {ts.worker.fullName}
                            </span>
                            <span className="ml-1.5 text-slate-500">
                              ({SHIFT_LABELS[ts.shift] ?? ts.shift} · {ts.workUnits} công
                              {ts.overtimeHours > 0
                                ? ` + ${ts.overtimeHours}h OT`
                                : ""}
                              )
                            </span>
                          </div>
                          <span className="font-semibold text-emerald-700">
                            {formatVnd(ts.computedLaborCost)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
