export const PROJECT_ROLE_LABELS: Record<string, string> = {
  PM: "Quản lý dự án (PM)",
  DESIGN: "Thiết kế",
  SUPERVISOR: "Giám sát hiện trường",
  ACCOUNTANT: "Kế toán",
  WAREHOUSE: "Kho / Mua hàng",
  SALES: "Kinh doanh",
  MEMBER: "Thành viên",
};

export const PROJECT_ROLE_OPTIONS = [
  "PM",
  "DESIGN",
  "SUPERVISOR",
  "ACCOUNTANT",
  "WAREHOUSE",
  "SALES",
  "MEMBER",
] as const;
