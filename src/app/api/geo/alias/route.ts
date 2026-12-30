import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { normalizeText } from "@/lib/text";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const q = normalizeText(url.searchParams.get("q") ?? "");
  if (q.length < 2) return NextResponse.json({ suggestions: [] });

  const aliases = await prisma.oldAlias.findMany({
    where: { keywordNormalized: { contains: q } },
    include: { province: true },
    take: 25,
    orderBy: { keywordNormalized: "asc" },
  });

  const seen = new Set<string>();
  const suggestions = aliases
    .filter((a) => {
      const key = `${a.provinceCode}-${a.type}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 8)
    .map((a) => ({
      keyword: a.keyword,
      type: a.type,
      provinceCode: a.provinceCode,
      provinceName: a.province.name,
      provinceShortCode: a.province.shortCode,
    }));

  return NextResponse.json({ suggestions });
}
