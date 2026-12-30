import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const provinceCode = Number(url.searchParams.get("provinceCode"));
  if (!Number.isInteger(provinceCode) || provinceCode <= 0) {
    return NextResponse.json({ communes: [] });
  }

  const communes = await prisma.commune.findMany({
    where: { provinceCode },
    orderBy: { name: "asc" },
    select: { code: true, name: true, divisionType: true },
  });

  return NextResponse.json({ communes });
}
