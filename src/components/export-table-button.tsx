"use client";

import { useState } from "react";
import { downloadXlsx } from "@/lib/export-client";

export function ExportTableButton({
  fileName,
  sheetName,
  headers,
  rows,
  label = "Xuất Excel",
}: {
  fileName: string;
  sheetName: string;
  headers: string[];
  rows: Array<Array<string | number>>;
  label?: string;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleExport() {
    try {
      setPending(true);
      setError(null);
      await downloadXlsx(fileName, sheetName, headers, rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không xuất được Excel");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="inline-flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={handleExport}
        disabled={pending}
        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
      >
        {pending ? "Đang xuất..." : label}
      </button>
      {error && <span className="text-[11px] text-rose-600">{error}</span>}
    </div>
  );
}
