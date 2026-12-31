# ERPIRR — ERP Ngành Thi Công Tưới Tự Động (Chuẩn MEPF)

Hệ thống ERP chuyên biệt cho doanh nghiệp thi công trọn gói hệ thống tưới tự động (**Cảnh quan** & **Nông nghiệp**), xây dựng bằng **Next.js (TypeScript)** + **Tailwind CSS** + **Prisma** (SQLite local / PostgreSQL production).

## Tài liệu Kiến trúc
- [01-system-blueprint.md](docs/01-system-blueprint.md): Kiến trúc 10 module, quy trình MEPF-Irrigation, bộ 12 Form mẫu & phân quyền RBAC.
- [02-database-schema.md](docs/02-database-schema.md): Sơ đồ ERD, đặc tả bảng dữ liệu, liên thông Hiện trường → Chi phí → P&L & Dòng tiền.
- [03-deployment.md](docs/03-deployment.md): Hướng dẫn triển khai Local / VPS / Docker / Serverless.
- [04-cau-truc-va-bieu-do-logic.md](docs/04-cau-truc-va-bieu-do-logic.md): Cấu trúc thư mục, ERD theo nhóm và toàn bộ biểu đồ logic nghiệp vụ hiện tại.
- [06-go-live-checklist.md](docs/06-go-live-checklist.md): Checklist P0/P1 go-live (PostgreSQL, backup, R2, Telegram Bot, phân quyền công trình, offline/watermark).

## Khởi chạy Local

```bash
npm install
npx prisma db push
npm run db:seed
npm run dev
```

Trên Windows có thể nhấp đúp `start.bat` để tự cài đặt, đồng bộ DB và mở app.

Để xoá dữ liệu demo mẫu (giữ tài khoản đăng nhập, địa giới hành chính, danh mục thu chi, Kho Tổng và mọi dự án/khách hàng bạn tự tạo):

```bash
npm run db:clear
```

Mở trình duyệt tại `http://localhost:3000`. Hệ thống yêu cầu đăng nhập; sau khi `npm run db:seed`, dùng một trong các tài khoản demo (mật khẩu chung: `erpirr123`):

| Vai trò (RBAC) | Email |
| :--- | :--- |
| Ban Giám đốc (toàn quyền) | `director@erpirr.vn` |
| Kinh doanh / Dự án | `sales@erpirr.vn` |
| Kỹ sư Thiết kế & Dự toán | `design@erpirr.vn` |
| Chỉ huy trưởng / Hiện trường | `pm@erpirr.vn` |
| Mua hàng & Kho | `warehouse@erpirr.vn` |
| Kế toán | `accounting@erpirr.vn` |
| Kỹ thuật Bảo hành O&M | `om@erpirr.vn` |

Cấu hình phiên đăng nhập trong `.env` (xem `.env.example`): `SESSION_SECRET` (bắt buộc đổi khi triển khai thật) và `SESSION_COOKIE_SECURE=true` khi chạy sau HTTPS.

## Chức năng chính (V2)

- **Địa giới hành chính VN mới**: đủ 34 tỉnh/TP + 3.321 xã/phường/đặc khu, tra cứu alias tên tỉnh/quận/huyện cũ, GPS (Lat/Lng) + bán kính công trình, mã công trình dạng `HCM-26-001`.
- **BOQ & định mức**: import BOQ từ Excel (có file mẫu), rã Kit BOM, hao hụt, đối soát định mức BOQ ↔ thực xuất/hoàn trả, chặn vượt định mức (chỉ Giám đốc được ghi đè).
- **Kho**: nhập kho NCC (GRN), xuất công trình, thu hồi, điều chuyển giữa kho; quy đổi Cuộn↔Mét; kiểm tồn không âm.
- **Ví tạm ứng kỹ sư**: đề xuất tạm ứng → Giám đốc duyệt → Kế toán giải ngân → khai báo chi (Quick Chips, gợi ý từ khóa, cảnh báo định mức, ảnh chứng từ) → duyệt trừ ví & cộng chi phí công trình → hoàn ứng / chuyển quỹ ngang.
- **Phân quyền RBAC** theo vai trò; nhật ký chứng từ bất biến bằng bộ đếm DB.

## Lệnh Kiểm tra

```bash
npm run typecheck
npm run test
npm run build
```

## Triển khai

Xem [docs/03-deployment.md](docs/03-deployment.md) cho hướng dẫn chạy local, VPS nội bộ, Docker và hosting serverless (PostgreSQL + object storage).
