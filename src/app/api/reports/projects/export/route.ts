import { getSession } from "@/lib/auth";
import { buildWorkbookBuffer, xlsxResponseHeaders } from "@/lib/excel";
import { getAccessibleProjectIds } from "@/lib/project-access";
import { getDashboardOverview } from "@/lib/queries/erp-queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return new Response("Unauthorized", { status: 401 });
  }
  const accessible = await getAccessibleProjectIds(session.user);
  const { projectRows, totals } = await getDashboardOverview(accessible);

  const header = [
    "Mã dự án",
    "Tên dự án",
    "Chủ đầu tư",
    "Tỉnh/Thành phố",
    "Phân loại",
    "Trạng thái",
    "Tiến độ TB (%)",
    "Giá trị HĐ (+VO) (VNĐ)",
    "Chi phí thực tế (VNĐ)",
    "Lãi gộp (VNĐ)",
    "Biên lãi gộp (%)",
    "Dòng tiền ròng (VNĐ)",
  ];

  const rows: Array<Array<string | number>> = projectRows.map((p) => [
    p.code,
    p.name,
    p.customerName,
    p.provinceName ?? "",
    p.segment === "LANDSCAPE" ? "Cảnh quan" : p.segment === "AGRICULTURE" ? "Nông nghiệp" : p.segment,
    p.status,
    p.avgProgressPct,
    Math.round(p.finance.contractRevenue),
    Math.round(p.finance.totalActualCost),
    Math.round(p.finance.grossProfit),
    p.finance.grossMarginPct,
    Math.round(p.finance.netCashflow),
  ]);

  const totalRow: Array<string | number> = [
    "TỔNG CỘNG",
    `${projectRows.length} dự án`,
    "",
    "",
    "",
    "",
    "",
    Math.round(totals.totalRevenue),
    Math.round(totals.totalActualCost),
    Math.round(totals.totalGrossProfit),
    totals.totalRevenue > 0
      ? Math.round((totals.totalGrossProfit / totals.totalRevenue) * 1000) / 10
      : 0,
    Math.round(totals.totalNetCashflow),
  ];

  const widths = [13, 38, 28, 20, 12, 16, 12, 20, 20, 18, 13, 20];
  const buffer = await buildWorkbookBuffer([
    { name: "P&L Du an", rows: [header, ...rows, totalRow], widths },
  ]);
  const stamp = new Date().toISOString().slice(0, 10);

  return new Response(new Uint8Array(buffer), {
    status: 200,
    headers: xlsxResponseHeaders(`ERPIRR-PL-Du-an-${stamp}.xlsx`),
  });
}
