import { buildWorkbookBuffer, xlsxResponseHeaders } from "@/lib/excel";

export const runtime = "nodejs";

export async function GET() {
  const rows: Array<Array<string | number>> = [
    ["Hạng mục", "Mã SKU", "Số lượng", "Hao hụt (%)", "Đơn giá bán", "Mã Zone"],
    ["Trạm bơm & Tủ điều khiển", "PUMP-PED-4HP", 1, 0, 18500000, ""],
    ["Đường ống trục chính", "PIPE-HDPE-32", 600, 5, 28000, ""],
    ["Thiết bị đầu tưới theo Zone", "KIT-SPRAY-1804", 80, 0, 310000, "Z01"],
  ];
  const buffer = await buildWorkbookBuffer([
    { name: "BOQ", rows, widths: [32, 20, 10, 12, 15, 10] },
  ]);
  return new Response(new Uint8Array(buffer), {
    headers: xlsxResponseHeaders("mau-import-boq.xlsx"),
  });
}
