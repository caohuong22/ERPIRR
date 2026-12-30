/**
 * Xuất Excel phía trình duyệt: gửi dữ liệu đã lọc/sắp xếp lên Route Handler
 * (exceljs chạy trên server) rồi tải file .xlsx về máy.
 */
export async function downloadXlsx(
  fileName: string,
  sheetName: string,
  headers: string[],
  rows: Array<Array<string | number>>
): Promise<void> {
  const res = await fetch("/api/export/xlsx", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fileName, sheetName, headers, rows }),
  });
  if (!res.ok) {
    let message = `Xuất Excel thất bại (mã ${res.status})`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data?.error) message = data.error;
    } catch {
      // ignore
    }
    throw new Error(message);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName.toLowerCase().endsWith(".xlsx") ? fileName : `${fileName}.xlsx`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
