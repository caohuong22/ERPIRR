import type { Prisma } from "@prisma/client";

type SequenceDb = Pick<Prisma.TransactionClient, "docSequence">;

export interface DocNoOptions {
  /** Có chèn năm hiện tại vào giữa tiền tố và số thứ tự hay không. Mặc định: true */
  includeYear?: boolean;
  /** Độ dài tối thiểu của phần số thứ tự. Mặc định: 5 */
  padStart?: number;
  /** Khóa bộ đếm riêng (nếu muốn giá trị sinh ra khác khóa đếm). Mặc định = prefix */
  key?: string;
}

/**
 * Sinh số chứng từ duy nhất bằng bộ đếm nguyên tử trong DB (bảng DocSequence).
 * Nên gọi bên trong cùng transaction với thao tác tạo chứng từ để tránh trùng số.
 */
export async function nextDocNo(
  db: SequenceDb,
  prefix: string,
  options: DocNoOptions = {}
): Promise<string> {
  const { includeYear = true, padStart = 5, key = prefix } = options;

  const sequence = await db.docSequence.upsert({
    where: { key },
    create: { key, value: 1 },
    update: { value: { increment: 1 } },
  });

  const serial = String(sequence.value).padStart(padStart, "0");
  return includeYear
    ? `${prefix}-${new Date().getFullYear()}-${serial}`
    : `${prefix}-${serial}`;
}
