import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatVnd } from "@/lib/format";

export const dynamic = "force-dynamic";

/** Bảng mã Code39 (9 phần tử: bar/space xen kẽ, 1 = rộng, 0 = hẹp). */
const CODE39: Record<string, string> = {
  "0": "000110100",
  "1": "100100001",
  "2": "001100001",
  "3": "101100000",
  "4": "000110001",
  "5": "100110000",
  "6": "001110000",
  "7": "000100101",
  "8": "100100100",
  "9": "001100100",
  A: "100001001",
  B: "001001001",
  C: "101001000",
  D: "000011001",
  E: "100011000",
  F: "001011000",
  G: "000001101",
  H: "100001100",
  I: "001001100",
  J: "000011100",
  K: "100000011",
  L: "001000011",
  M: "101000010",
  N: "000010011",
  O: "100010010",
  P: "001010010",
  Q: "000000111",
  R: "100000110",
  S: "001000110",
  T: "000010110",
  U: "110000001",
  V: "011000001",
  W: "111000000",
  X: "010010001",
  Y: "110010000",
  Z: "011010000",
  "-": "010000101",
  ".": "110000100",
  " ": "011000100",
  "*": "010010100",
};

function sanitizeCode39(raw: string): string {
  const upper = raw.toUpperCase();
  const cleaned = upper
    .split("")
    .map((ch) => (CODE39[ch] && ch !== "*" ? ch : "-"))
    .join("");
  return cleaned || "-";
}

function buildBarcode(code: string) {
  const full = `*${sanitizeCode39(code)}*`;
  const rects: Array<{ x: number; width: number }> = [];
  let x = 0;
  const narrow = 2;
  const wide = 6;
  const gap = 2;
  for (let c = 0; c < full.length; c++) {
    const pattern = CODE39[full[c]] ?? CODE39["-"];
    for (let i = 0; i < pattern.length; i++) {
      const w = pattern[i] === "1" ? wide : narrow;
      if (i % 2 === 0) rects.push({ x, width: w });
      x += w;
    }
    if (c < full.length - 1) x += gap;
  }
  return { rects, width: x };
}

export default async function BarcodePrintPage({
  params,
}: {
  params: Promise<{ itemId: string }>;
}) {
  const { itemId } = await params;
  const session = await getSession();
  if (!session) redirect(`/login?next=/print/barcode/${itemId}`);
  const item = await prisma.item.findUnique({
    where: { id: itemId },
    include: { uomConversions: true },
  });
  if (!item) notFound();

  const code = `IRR-${item.sku}`;
  const barcode = buildBarcode(code);
  const height = 70;

  return (
    <div className="mx-auto max-w-[520px] bg-white p-6 text-slate-900 print:p-0">
      <div className="no-print mb-5 flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
        <Link href="/warehouse" className="text-xs font-semibold text-slate-600 hover:text-slate-900">
          ← Quay lại Kho vật tư
        </Link>
        <PrintButton />
      </div>

      <div className="rounded-xl border-2 border-slate-900 p-6 text-center">
        <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-700">ERPIRR · Irrigation MEPF</p>
        <h1 className="mt-1 text-lg font-bold">{item.name}</h1>
        <p className="mt-0.5 text-xs text-slate-600">
          SKU: <strong>{item.sku}</strong> · ĐVT: {item.baseUom}
          {item.brand ? ` · ${item.brand}` : ""}
        </p>
        <div className="mt-4 flex justify-center">
          <svg
            viewBox={`0 0 ${barcode.width} ${height + 4}`}
            width="100%"
            style={{ maxWidth: 420 }}
            role="img"
            aria-label={`Mã vạch ${code}`}
          >
            {barcode.rects.map((r, idx) => (
              <rect key={idx} x={r.x} y={2} width={r.width} height={height} fill="#0f172a" />
            ))}
          </svg>
        </div>
        <p className="mt-1 font-mono text-sm font-bold tracking-[0.2em]">{code}</p>
        <div className="mt-4 flex justify-between border-t border-slate-300 pt-2 text-[11px] text-slate-600">
          <span>Giá bán: <strong>{formatVnd(item.listPrice)}</strong></span>
          <span>Giá vốn: <strong>{formatVnd(item.standardCost)}</strong></span>
        </div>
      </div>
      <p className="mt-3 text-center text-[10px] text-slate-400">
        Mã Code39 — quét bằng đầu đọc mã vạch / ứng dụng di động.
      </p>
    </div>
  );
}
