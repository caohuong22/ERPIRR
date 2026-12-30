export const ROLES = [
  "DIRECTOR",
  "SALES",
  "DESIGN",
  "PM_SITE",
  "WAREHOUSE",
  "ACCOUNTING",
  "OM_TECH",
] as const;

export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<string, string> = {
  DIRECTOR: "Ban Giám đốc",
  SALES: "Kinh doanh / Dự án",
  DESIGN: "Kỹ sư Thiết kế & Dự toán",
  PM_SITE: "Chỉ huy trưởng / Hiện trường",
  WAREHOUSE: "Mua hàng & Kho",
  ACCOUNTING: "Kế toán",
  OM_TECH: "Kỹ thuật Bảo hành O&M",
};
