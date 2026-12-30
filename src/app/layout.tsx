import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ERPIRR — ERP Thi Công Tưới Tự Động (Chuẩn MEPF)",
  description:
    "Hệ thống quản trị dự án thi công tưới tự động cảnh quan & nông nghiệp: BOQ, Dual UOM, Thi công hàng ngày, Nhân công, Form QA/QC MEPF và P&L Real-time.",
  applicationName: "ERPIRR",
  appleWebApp: {
    capable: true,
    title: "ERPIRR",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#059669",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi">
      <body>{children}</body>
    </html>
  );
}
