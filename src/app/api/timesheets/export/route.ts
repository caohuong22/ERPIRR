import type { NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { buildWorkbookBuffer, xlsxResponseHeaders } from "@/lib/excel";
import { getAccessibleProjectIds } from "@/lib/project-access";

const SHIFT_LABELS: Record<string, string> = {
  FULL_DAY: "Cả ngày",
  MORNING: "Ca sáng",
  AFTERNOON: "Ca chiều",
};

const WORKER_TYPE_LABELS: Record<string, string> = {
  INTERNAL_TECH: "Nội bộ",
  DAILY_CASUAL: "Công nhật",
};

function formatDateVN(date: Date): string {
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return new Response("Unauthorized", { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const monthParam = searchParams.get("month") ?? "";
  const projectId = searchParams.get("projectId") ?? "";

  let year = new Date().getFullYear();
  let month = new Date().getMonth() + 1;
  const match = /^(\d{4})-(\d{1,2})$/.exec(monthParam);
  if (match) {
    const y = Number(match[1]);
    const m = Number(match[2]);
    if (y >= 2000 && y <= 2100 && m >= 1 && m <= 12) {
      year = y;
      month = m;
    }
  }

  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 1));

  // Phân quyền theo công trình: vai trò hiện trường chỉ xuất được dữ liệu dự án được phân công
  const accessibleProjectIds = await getAccessibleProjectIds(session.user);
  if (projectId && accessibleProjectIds !== null && !accessibleProjectIds.includes(projectId)) {
    return new Response("Forbidden", { status: 403 });
  }
  const projectFilter =
    accessibleProjectIds === null
      ? projectId
        ? { projectId }
        : {}
      : { projectId: projectId ? projectId : { in: accessibleProjectIds } };

  const [timesheets, project] = await Promise.all([
    prisma.laborTimesheet.findMany({
      where: {
        workDate: { gte: start, lt: end },
        ...projectFilter,
        // Chỉ xuất các lượt chấm công thuộc DSR đã duyệt
        OR: [{ dsrId: null }, { dsr: { status: "APPROVED" } }],
      },
      include: {
        worker: true,
        project: { select: { code: true, name: true } },
        dsr: { select: { reportNo: true } },
      },
      orderBy: [{ workDate: "asc" }, { id: "asc" }],
    }),
    projectId
      ? prisma.project.findUnique({ where: { id: projectId }, select: { code: true } })
      : Promise.resolve(null),
  ]);

  const header = [
    "Ngày",
    "Mã DSR",
    "Mã dự án",
    "Dự án",
    "Mã thợ",
    "Họ tên",
    "Loại thợ",
    "Ca làm việc",
    "Công",
    "Tăng ca (giờ)",
    "Phụ cấp (VNĐ)",
    "Lương tính (VNĐ)",
    "Ghi chú",
    "Người duyệt",
  ];

  const dataRows: Array<Array<string | number>> = timesheets.map((t) => [
    formatDateVN(t.workDate),
    t.dsr?.reportNo ?? "",
    t.project.code,
    t.project.name,
    t.worker.code,
    t.worker.fullName,
    WORKER_TYPE_LABELS[t.worker.workerType] ?? t.worker.workerType,
    SHIFT_LABELS[t.shift] ?? t.shift,
    t.workUnits,
    t.overtimeHours,
    Math.round(t.siteAllowanceAmount),
    Math.round(t.computedLaborCost),
    t.assignedWorkNote ?? "",
    t.approvedBy ?? "",
  ]);

  const totalUnits = timesheets.reduce((s, t) => s + t.workUnits, 0);
  const totalOt = timesheets.reduce((s, t) => s + t.overtimeHours, 0);
  const totalAllowance = timesheets.reduce((s, t) => s + t.siteAllowanceAmount, 0);
  const totalLabor = timesheets.reduce((s, t) => s + t.computedLaborCost, 0);

  const totalRow: Array<string | number> = [
    "TỔNG CỘNG",
    "",
    "",
    `${timesheets.length} lượt chấm công`,
    "",
    "",
    "",
    "",
    totalUnits,
    totalOt,
    Math.round(totalAllowance),
    Math.round(totalLabor),
    "",
    "",
  ];

  const rows = [header, ...dataRows, totalRow];
  const widths = [12, 14, 12, 30, 11, 20, 13, 12, 8, 12, 14, 16, 30, 18];
  const buffer = await buildWorkbookBuffer([{ name: "Bang cong", rows, widths }]);

  const mm = String(month).padStart(2, "0");
  const fileName = `ERPIRR-Bang-cong-${project?.code ?? "Tat-ca"}-${year}-${mm}.xlsx`;

  return new Response(new Uint8Array(buffer), {
    status: 200,
    headers: xlsxResponseHeaders(fileName),
  });
}
