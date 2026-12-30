import {
  approveDailySiteReportAction,
  deleteDailySiteReportAction,
  rejectDailySiteReportAction,
  reopenDailySiteReportAction,
} from "@/app/actions";
import { ActionButton, EditModalButton } from "@/components/edit-modal";
import { DsrForm } from "@/components/dsr-form";
import { PayrollLockControls } from "@/components/payroll-lock-controls";
import { StatusBadge } from "@/components/status-badge";
import { TimesheetsGrid, type TimesheetGridRow } from "@/components/timesheet-grid";
import { InlineActionButton } from "@/components/wallet-inline-actions";
import {
  createWorkAssignmentAction,
  deleteWorkAssignmentAction,
  updateWorkAssignmentStatusAction,
} from "@/app/work-assignment-actions";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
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
  const canAssign = ["DIRECTOR", "PM_SITE", "DESIGN"].includes(role);
  const canUpdateAssignment = ["DIRECTOR", "PM_SITE"].includes(role);
  const assignments = await prisma.workAssignment.findMany({
    where: Array.isArray(accessibleProjectIds)
      ? { projectId: { in: accessibleProjectIds } }
      : {},
    include: {
      project: { select: { code: true } },
      task: { select: { title: true, phaseCode: true } },
      zone: { select: { zoneCode: true, zoneName: true } },
    },
    orderBy: [{ workDate: "desc" }, { createdAt: "desc" }],
    take: 100,
  });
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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Kế hoạch Giao việc theo Zone / Hạng mục ({assignments.length})
            </h2>
            <p className="text-xs text-slate-500">
              Chỉ huy trưởng giao đầu việc ngày/tuần kèm định mức mục tiêu; DSR đối chiếu tiến độ WBS theo công tác này.
            </p>
          </div>
          {canAssign && (
            <EditModalButton
              title="Giao việc thi công"
              action={createWorkAssignmentAction}
              fields={[
                {
                  name: "projectId",
                  label: "Dự án *",
                  type: "select",
                  options: data.projects.map((p) => ({ value: p.id, label: `${p.code} — ${p.name}` })),
                  required: true,
                  fullWidth: true,
                },
                {
                  name: "taskId",
                  label: "Đầu việc WBS",
                  type: "select",
                  options: [
                    { value: "", label: "— Không gắn WBS —" },
                    ...data.tasks.map((t) => ({
                      value: t.id,
                      label: `${t.project.code} · ${t.phaseCode}: ${t.title}`,
                    })),
                  ],
                  fullWidth: true,
                },
                {
                  name: "zoneId",
                  label: "Zone / Lô tưới",
                  type: "select",
                  options: [
                    { value: "", label: "— Toàn dự án —" },
                    ...data.zones.map((z) => ({ value: z.id, label: `${z.zoneCode} — ${z.zoneName}` })),
                  ],
                  fullWidth: true,
                },
                { name: "assignedTo", label: "Người / Tổ nhận việc *", required: true },
                { name: "uom", label: "ĐVT", defaultValue: "m" },
                { name: "workDate", label: "Ngày bắt đầu *", type: "date", required: true, defaultValue: currentMonth + "-01" },
                { name: "endDate", label: "Ngày kết thúc (nếu giao tuần)", type: "date" },
                { name: "targetQty", label: "Định mức mục tiêu", type: "number", min: 0, step: "any", defaultValue: 0 },
                { name: "note", label: "Yêu cầu kỹ thuật", type: "textarea", fullWidth: true },
              ]}
              triggerLabel="+ Giao việc"
              triggerClassName="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              submitLabel="Giao việc"
              showIcon={false}
            />
          )}
        </div>
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[900px] text-left text-xs">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2">Dự án / Zone</th>
                <th className="px-3 py-2">Đầu việc WBS</th>
                <th className="px-3 py-2">Người / Tổ</th>
                <th className="px-3 py-2">Thời gian</th>
                <th className="px-3 py-2 text-right">Mục tiêu</th>
                <th className="px-3 py-2">Trạng thái</th>
                {canUpdateAssignment && <th className="px-3 py-2 text-right">Thao tác</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {assignments.length === 0 && (
                <tr>
                  <td colSpan={canUpdateAssignment ? 7 : 6} className="px-3 py-6 text-center text-slate-500">
                    Chưa có kế hoạch giao việc nào.
                  </td>
                </tr>
              )}
              {assignments.map((a) => (
                <tr key={a.id}>
                  <td className="px-3 py-2 text-slate-700">
                    <span className="font-mono font-bold text-emerald-700">{a.project.code}</span>
                    {a.zone ? ` · ${a.zone.zoneCode}` : ""}
                  </td>
                  <td className="px-3 py-2 text-slate-700">{a.task?.title ?? "—"}</td>
                  <td className="px-3 py-2 font-semibold text-slate-900">{a.assignedTo}</td>
                  <td className="px-3 py-2 text-slate-600">
                    {formatDateVi(a.workDate)}{a.endDate ? ` → ${formatDateVi(a.endDate)}` : ""}
                    {a.note ? <p className="text-[10px] text-slate-400">{a.note}</p> : null}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums font-medium">
                    {formatNumber(a.targetQty)} {a.uom}
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                        a.status === "DONE"
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                          : a.status === "IN_PROGRESS"
                            ? "border-sky-200 bg-sky-50 text-sky-700"
                            : a.status === "CANCELLED"
                              ? "border-rose-200 bg-rose-50 text-rose-700"
                              : "border-amber-200 bg-amber-50 text-amber-700"
                      }`}
                    >
                      {a.status === "PLANNED" ? "Kế hoạch" : a.status === "IN_PROGRESS" ? "Đang làm" : a.status === "DONE" ? "Hoàn thành" : "Đã huỷ"}
                    </span>
                  </td>
                  {canUpdateAssignment && (
                    <td className="px-3 py-2 text-right">
                      <div className="flex justify-end gap-1">
                        {a.status === "PLANNED" && (
                          <ActionButton
                            action={updateWorkAssignmentStatusAction}
                            fields={{ id: a.id, status: "IN_PROGRESS" }}
                            label="Bắt đầu"
                            className="rounded-md border border-sky-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-sky-700"
                          />
                        )}
                        {a.status !== "DONE" && (
                          <ActionButton
                            action={updateWorkAssignmentStatusAction}
                            fields={{ id: a.id, status: "DONE" }}
                            label="Xong"
                            className="rounded-md border border-emerald-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-emerald-700"
                          />
                        )}
                        <ActionButton
                          action={deleteWorkAssignmentAction}
                          fields={{ id: a.id }}
                          label="Xoá"
                          confirmText="Xoá phiếu giao việc này?"
                          className="rounded-md border border-rose-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-rose-600"
                        />
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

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
            const parsePhotoList = (raw?: string | null): string[] => {
              if (!raw) return [];
              try {
                const parsedPhotos: unknown = JSON.parse(raw);
                return Array.isArray(parsedPhotos)
                  ? parsedPhotos.filter((p): p is string => typeof p === "string")
                  : [];
              } catch {
                return [];
              }
            };
            const photosBefore = parsePhotoList(dsr.photosBeforeJson);
            const photosAfter = parsePhotoList(dsr.photosAfterJson);
            const photos = parsePhotoList(dsr.photosJson);
            let equipmentUsage: Array<{ name: string; hours?: number; qty?: number; note?: string }> = [];
            if (dsr.equipmentUsageJson) {
              try {
                const parsedEquipment: unknown = JSON.parse(dsr.equipmentUsageJson);
                if (Array.isArray(parsedEquipment)) {
                  equipmentUsage = parsedEquipment as typeof equipmentUsage;
                }
              } catch {
                equipmentUsage = [];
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
                {(dsr.approvedBy || dsr.rejectReason || dsr.issuesBlockers || photos.length > 0 || equipmentUsage.length > 0) && (
                  <div className="mt-2 space-y-1.5 rounded-lg bg-white px-3 py-2 text-[11px] text-slate-600">
                    {equipmentUsage.length > 0 && (
                      <p>
                        <strong className="text-slate-800">Ca máy:</strong>{" "}
                        {equipmentUsage
                          .map((eq) => `${eq.name}${eq.hours ? ` ${eq.hours}h` : ""}${eq.qty ? ` ×${eq.qty}` : ""}${eq.note ? ` (${eq.note})` : ""}`)
                          .join(" · ")}
                      </p>
                    )}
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
                        {(photosBefore.length > 0 || photosAfter.length > 0 ? (
                          <>
                            {photosBefore.map((photo, index) => (
                              <a key={`b-${photo}`} href={`/api/files/${photo}`} target="_blank" rel="noreferrer" className="rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 font-semibold text-sky-700">
                                Trước #{index + 1}
                              </a>
                            ))}
                            {photosAfter.map((photo, index) => (
                              <a key={`a-${photo}`} href={`/api/files/${photo}`} target="_blank" rel="noreferrer" className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                                Sau #{index + 1}
                              </a>
                            ))}
                            {photos.filter((p) => !photosBefore.includes(p) && !photosAfter.includes(p)).map((photo, index) => (
                              <a key={`p-${photo}`} href={`/api/files/${photo}`} target="_blank" rel="noreferrer" className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-semibold text-slate-700">
                                Ảnh #{index + 1}
                              </a>
                            ))}
                          </>
                        ) : (
                          photos.map((photo, index) => (
                            <a
                              key={photo}
                              href={`/api/files/${photo}`}
                              target="_blank"
                              rel="noreferrer"
                              className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700 hover:bg-emerald-100"
                            >
                              Ảnh #{index + 1}
                            </a>
                          ))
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
