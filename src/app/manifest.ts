import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ERPIRR Mobile — Thi công tưới tự động",
    short_name: "ERPIRR",
    description:
      "Ứng dụng mobile cho kỹ sư hiện trường: gợi ý dự án theo GPS/phân công, ghi nhật ký thi công, chấm công nhiều thợ, khai báo chi phí có chứng từ và theo dõi ví tạm ứng.",
    start_url: "/m",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f8fafc",
    theme_color: "#059669",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      { name: "Ghi nhật ký thi công", url: "/m/ghi-nhat" },
      { name: "Khai báo chi phí", url: "/m/chi-phi" },
      { name: "Dự án của tôi", url: "/m/du-an" },
    ],
  };
}
