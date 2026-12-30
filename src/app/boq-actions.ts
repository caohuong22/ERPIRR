"use server";

import { revalidatePath } from "next/cache";
import ExcelJS from "exceljs";
import { ACCESS_DENIED_MESSAGE, requireRole } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { recalculateBoqVersionTotals } from "@/lib/boq";
import { prisma } from "@/lib/db";
import { canAccessProject } from "@/lib/project-access";
import { calculateEffectiveBoqQty } from "@/lib/domain/irrigation-math";
import { normalizeText } from "@/lib/text";

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

type Row = Record<string, unknown>;

function pick(row: Row, keys: string[]): unknown {
  for (const k of keys) {
    if (row[k] !== undefined && row[k] !== null && row[k] !== "") return row[k];
  }
  return undefined;
}

function toNumber(v: unknown, fallback = 0): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : fallback;
  const n = Number(String(v ?? "").replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : fallback;
}

export async function importBoqExcelAction(formData: FormData) {
  const user = await requireRole(["DIRECTOR", "DESIGN", "PM_SITE"]);
  if (!user) {
    return { ok: false as const, error: ACCESS_DENIED_MESSAGE };
  }

  const projectId = String(formData.get("projectId") ?? "");
  const file = formData.get("file");
  const versionTitle = String(formData.get("versionTitle") ?? "").trim();
  if (!projectId) return { ok: false as const, error: "Thiếu dự án" };
  if (!(await canAccessProject(user, projectId))) {
    return { ok: false as const, error: "Bạn chưa được phân công vào dự án này." };
  }
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false as const, error: "Vui lòng chọn file Excel (.xlsx/.xls)" };
  }
  if (file.size > 5 * 1024 * 1024) {
    return { ok: false as const, error: "File Excel tối đa 5MB" };
  }

  let rawRows: Row[];
  try {
    const arrayBuffer = await file.arrayBuffer();
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(arrayBuffer);
    const worksheet = workbook.worksheets[0];
    if (!worksheet) throw new Error("File không có sheet dữ liệu");
    const headers: string[] = [];
    worksheet.getRow(1).eachCell({ includeEmpty: true }, (cell, colNumber) => {
      headers[colNumber] = normalizeText(cell.text ?? "");
    });
    const records: Row[] = [];
    worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (rowNumber === 1) return;
      const normalized: Row = {};
      let hasValue = false;
      headers.forEach((header, colNumber) => {
        if (!header) return;
        const cell = row.getCell(colNumber);
        let value: unknown = cell.value;
        if (value && typeof value === "object" && !(value instanceof Date)) {
          const maybeFormula = value as { result?: unknown; text?: unknown };
          if ("result" in value && maybeFormula.result !== undefined && maybeFormula.result !== null) {
            value = maybeFormula.result;
          } else if (typeof maybeFormula.text === "string") {
            value = maybeFormula.text;
          }
        }
        if (value instanceof Date) value = value.toISOString();
        if (value !== undefined && value !== null && value !== "") hasValue = true;
        normalized[header] = value ?? "";
      });
      if (hasValue) records.push(normalized);
    });
    rawRows = records;
  } catch (err) {
    return {
      ok: false as const,
      error: `Không đọc được file Excel: ${err instanceof Error ? err.message : "lỗi định dạng"}`,
    };
  }

  const parsedRows = rawRows
    .map((r, idx) => ({
      rowNo: idx + 2,
      sectionTitle: String(pick(r, ["hang muc", "nhom hang muc", "hangmuc", "section", "sectiontitle"]) ?? "").trim(),
      sku: String(pick(r, ["ma sku", "sku", "ma vat tu", "mavattu"]) ?? "").trim().toUpperCase(),
      qty: toNumber(pick(r, ["so luong", "qty", "soluong", "sl", "khoi luong"]), 0),
      wastagePct: toNumber(pick(r, ["hao hut", "hao hut %", "wastage", "wastagepct", "wastage pct"]), 0),
      unitSellPrice: toNumber(pick(r, ["don gia ban", "dongia ban", "don gia", "unit sell price", "unit sell", "unitprice"]), NaN),
      zoneCode: String(pick(r, ["ma zone", "zone", "mazone", "khu vuc", "zone code"]) ?? "").trim().toUpperCase(),
    }))
    .filter((r) => r.sku !== "" || r.sectionTitle !== "");

  if (parsedRows.length === 0) {
    return { ok: false as const, error: "File Excel không có dòng dữ liệu hợp lệ (cần cột 'Mã SKU', 'Số lượng')" };
  }

  const errors: string[] = [];
  const skus = Array.from(new Set(parsedRows.map((r) => r.sku).filter(Boolean)));
  const items = await prisma.item.findMany({
    where: { sku: { in: skus } },
    include: { kitComponents: { include: { componentItem: true } } },
  });
  const itemBySku = new Map(items.map((i) => [i.sku.toUpperCase(), i]));
  const zones = await prisma.irrigationZone.findMany({ where: { projectId } });
  const zoneByCode = new Map(zones.map((z) => [z.zoneCode.toUpperCase(), z.id]));

  for (const r of parsedRows) {
    if (!r.sku) { errors.push(`Dòng ${r.rowNo}: thiếu Mã SKU`); continue; }
    if (!itemBySku.has(r.sku)) { errors.push(`Dòng ${r.rowNo}: SKU "${r.sku}" chưa có trong danh mục vật tư`); continue; }
    if (!(r.qty > 0)) { errors.push(`Dòng ${r.rowNo}: Số lượng phải > 0`); }
    if (r.wastagePct < 0 || r.wastagePct > 50) { errors.push(`Dòng ${r.rowNo}: Hao hụt phải trong khoảng 0–50%`); }
    if (r.zoneCode && !zoneByCode.has(r.zoneCode)) { errors.push(`Dòng ${r.rowNo}: Mã Zone "${r.zoneCode}" không thuộc dự án`); }
  }
  if (errors.length > 0) {
    return { ok: false as const, error: errors.slice(0, 6).join("; ") + (errors.length > 6 ? `… (+${errors.length - 6} lỗi)` : "") };
  }

  const latest = await prisma.boqVersion.findFirst({
    where: { projectId },
    orderBy: { versionNo: "desc" },
    select: { versionNo: true },
  });
  const nextVersionNo = (latest?.versionNo ?? 0) + 1;

  const result = await prisma.$transaction(async (tx) => {
    const boq = await tx.boqVersion.create({
      data: {
        projectId,
        versionNo: nextVersionNo,
        title: versionTitle || `BOQ Import từ Excel (${file.name})`,
        status: "DRAFT",
        vatRate: 0.08,
      },
    });

    const sectionCache = new Map<string, string>();
    let createdLines = 0;

    for (const r of parsedRows) {
      const item = itemBySku.get(r.sku)!;
      const sectionTitle = r.sectionTitle || "Hạng mục BOQ Import";
      let sectionId = sectionCache.get(sectionTitle);
      if (!sectionId) {
        const count = await tx.boqSection.count({ where: { boqVersionId: boq.id } });
        const section = await tx.boqSection.create({
          data: {
            boqVersionId: boq.id,
            sortOrder: count + 1,
            sectionCode: ROMAN[count] ?? String(count + 1),
            title: sectionTitle,
          },
        });
        sectionId = section.id;
        sectionCache.set(sectionTitle, sectionId);
      }

      const wastageRatio = r.wastagePct / 100;
      const effectiveQty = calculateEffectiveBoqQty(r.qty, wastageRatio);
      const unitSell = Number.isFinite(r.unitSellPrice) ? r.unitSellPrice : item.listPrice;
      const kitSnapshotJson =
        item.itemType === "KIT" && item.kitComponents.length > 0
          ? JSON.stringify(
              item.kitComponents.map((kc) => ({
                sku: kc.componentItem.sku,
                name: kc.componentItem.name,
                qtyPerKit: kc.quantityPerKit,
                uom: kc.uom,
              }))
            )
          : null;

      await tx.boqLine.create({
        data: {
          boqVersionId: boq.id,
          sectionId,
          zoneId: r.zoneCode ? zoneByCode.get(r.zoneCode)! : null,
          itemId: item.id,
          qty: r.qty,
          uom: item.baseUom,
          wastagePct: wastageRatio,
          effectiveQty,
          unitCost: item.standardCost,
          unitSellPrice: unitSell,
          lineCost: effectiveQty * item.standardCost,
          lineTotal: effectiveQty * unitSell,
          kitSnapshotJson,
        },
      });
      createdLines++;
    }

    await recalculateBoqVersionTotals(tx, boq.id);
    const updated = await tx.boqVersion.findUniqueOrThrow({ where: { id: boq.id } });

    await writeAudit(
      {
        actor: user,
        action: "BOQ_IMPORTED",
        entityType: "BOQ_VERSION",
        entityId: boq.id,
        projectId,
        summary: `${user.name} import BOQ v${updated.versionNo} từ file ${file.name}: ${createdLines} dòng`,
        metadata: {
          versionNo: updated.versionNo,
          lines: createdLines,
          totalSellAfterTax: updated.totalSellAfterTax,
          fileName: file.name,
        },
      },
      tx
    );

    return {
      versionNo: updated.versionNo,
      lines: createdLines,
      totalSellAfterTax: updated.totalSellAfterTax,
    };
  });

  revalidatePath("/");
  revalidatePath("/projects");
  revalidatePath(`/projects/${projectId}`);
  revalidatePath("/warehouse");
  return {
    ok: true as const,
    summary: `Đã import BOQ v${result.versionNo}: ${result.lines} dòng, tổng chào bán sau VAT ${Math.round(result.totalSellAfterTax).toLocaleString("vi-VN")} đ`,
  };
}
