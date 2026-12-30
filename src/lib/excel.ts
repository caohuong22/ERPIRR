import ExcelJS from "exceljs";

export interface WorkbookSheetInput {
  name: string;
  rows: Array<Array<string | number>>;
  widths?: number[];
}

export async function buildWorkbookBuffer(sheets: WorkbookSheetInput[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  for (const sheetInput of sheets) {
    const sheetName = (sheetInput.name || "Sheet1").replace(/[\\/*?:[\]]/g, " ").slice(0, 31) || "Sheet1";
    const ws = workbook.addWorksheet(sheetName);
    ws.addRows(sheetInput.rows);
    const colCount = sheetInput.rows.reduce((max, row) => Math.max(max, row.length), 0);
    for (let i = 0; i < colCount; i++) {
      const autoWidth =
        sheetInput.rows.reduce((max, row) => Math.max(max, String(row[i] ?? "").length), 0) + 3;
      ws.getColumn(i + 1).width = sheetInput.widths?.[i] ?? Math.min(45, Math.max(12, autoWidth));
    }
    if (sheetInput.rows.length > 0) {
      ws.getRow(1).font = { bold: true };
    }
  }
  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export function xlsxResponseHeaders(fileName: string): Record<string, string> {
  const safeName = fileName.replace(/["\\\r\n]/g, "_");
  return {
    "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Content-Disposition": `attachment; filename="${safeName}"`,
    "Cache-Control": "no-store",
  };
}
