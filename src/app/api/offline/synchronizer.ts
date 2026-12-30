import { z } from "zod";

export const offlineSyncItemSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(["CLAIM", "DSR"]),
  payload: z.record(z.string(), z.string()),
  fileBase64: z.string().nullable().optional(),
  fileName: z.string().nullable().optional(),
  fileType: z.string().nullable().optional(),
  originalFileBase64: z.string().nullable().optional(),
  originalFileName: z.string().nullable().optional(),
  originalFileType: z.string().nullable().optional(),
});

export const offlineSyncRequestSchema = z.object({
  items: z.array(offlineSyncItemSchema).max(50),
});

export function withOriginalSuffix(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? `${name.slice(0, dot)}-original${name.slice(dot)}` : `${name}-original`;
}

export function fileFromBase64(
  base64: string | null | undefined,
  name: string | null | undefined,
  type: string | null | undefined
): File | null {
  if (!base64) return null;
  const buffer = Buffer.from(base64, "base64");
  if (buffer.length === 0) return null;
  const mime = type || "image/jpeg";
  const ext =
    mime === "image/png"
      ? ".png"
      : mime === "image/webp"
        ? ".webp"
        : mime === "application/pdf"
          ? ".pdf"
          : ".jpg";
  const fileName = name && /\.(jpg|jpeg|png|webp|pdf)$/i.test(name) ? name : `upload${ext}`;
  return new File([buffer], fileName, { type: mime });
}
