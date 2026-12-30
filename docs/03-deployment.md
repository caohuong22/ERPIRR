# Triển khai ERPIRR (Local & Hosting)

## 1. Chạy Local (phát triển)

```bash
npm install
npx prisma db push
npm run db:seed
npm run dev
```

- Truy cập `http://localhost:3000`
- Tài khoản demo: `director@erpirr.vn` / `erpirr123` (xem bảng phân quyền trong `README.md`)
- Dữ liệu SQLite nằm tại `prisma/dev.db`
- File chứng từ tải lên nằm tại `storage/uploads/` (hoặc thư mục cấu hình bởi `UPLOAD_DIR`)

## 2. Chạy Production trên máy chủ nội bộ / VPS (khuyến nghị giai đoạn đầu)

Phù hợp công ty dùng nội bộ (< 30 người dùng đồng thời), dữ liệu gọn, dễ sao lưu.

```bash
npm ci
npx prisma generate
npx prisma db push
# Bỏ qua db:seed nếu là dữ liệu thật
npm run build
npm run start
```

Cấu hình `.env` tối thiểu:

```env
DATABASE_URL="file:./dev.db"
SESSION_SECRET="<chuỗi-ngẫu-nhiên-32+-ký-tự>"
SESSION_COOKIE_SECURE="false"          # đổi thành "true" khi chạy sau HTTPS
UPLOAD_DIR="./storage/uploads"
```

**Sao lưu:** copy tệp `prisma/dev.db` + thư mục `storage/uploads/` (chạy cron hằng ngày; dùng `sqlite3 .backup` nếu có ghi đồng thời).
**Tài nguyên gợi ý:** 2 vCPU / 2 GB RAM / 20 GB SSD cho quy mô nhỏ; dùng Nginx/Caddy làm reverse proxy + HTTPS.

### 2.1 VPS native với Next.js `standalone` (khuyến nghị khi VPS ≤ 4 GB RAM)

Theo quyết định kiến trúc (xem `docs/04-cau-truc-va-bieu-do-logic.md` §9), VPS nhỏ nên chạy trực tiếp thay vì bọc Docker:

1. Khi triển khai production, bật `output: "standalone"` trong `next.config.ts` (không bật khi chạy `next dev`/`next start` local).
2. Build & chạy bằng **PM2** hoặc **systemd**:

```bash
npm ci
npx prisma generate
npx prisma db push          # hoặc npx prisma migrate deploy nếu dùng migration
npm run build
cp -r public .next/standalone/ 2>/dev/null || true
cp -r .next/static .next/standalone/.next/
node .next/standalone/server.js
```

3. Đặt **Caddy/Nginx** phía trước để bật HTTPS, `SESSION_COOKIE_SECURE="true"`, và cấu hình backup cron hằng đêm (sau này `pg_dump` → Cloudflare R2).
4. Lộ trình CSDL: SQLite chỉ phù hợp nội bộ rất nhỏ; **chuyển PostgreSQL 16 native sớm** trước khi nhiều người dùng/đồng thời. Khi đó: `provider = "postgresql"` → `DATABASE_URL` → migrate; giữ nguyên kiểu `Float` trong bước 1, sau đó mới migrate tiền sang `Decimal`/`BigInt` để tránh vỡ hàng loạt action/test.
5. **Docker vẫn là phương án phụ** khi VPS ≥ 4 GB RAM hoặc cần deploy lặp lại giữa nhiều môi trường — không bắt buộc.

### 2.2 Mobile PWA `/m`, upload chứng từ &amp; Telegram (tùy chọn)

- PWA (`/m`) cần HTTPS khi chạy thật (localhost vẫn cài/test được). Service Worker `public/sw.js` tự đăng ký khi vào `/m` và cache network-first cho trang mobile.
- Upload chứng từ mobile đi qua Route Handler `POST /api/uploads/receipt` (tối đa 8MB, ảnh/PDF, lưu `storage/uploads/claims`) rồi mới gọi Server Action tạo phiếu chi — không đẩy file lớn qua Server Action.
- Thông báo Telegram: điền `TELEGRAM_BOT_TOKEN` và `TELEGRAM_CHAT_ID` trong `.env` để bật thông báo khi có đề xuất/phiếu chi mới hoặc được duyệt; bỏ trống thì bỏ qua an toàn. Webhook duyệt 1 chạm cần bot + domain HTTPS công khai (chưa triển khai).
- Xuất bảng công: `GET /api/timesheets/export?month=YYYY-MM&projectId=...` (yêu cầu cookie đăng nhập) trả file Excel bảng công tháng kèm dòng tổng cộng.

## 3. Docker / Docker Compose

```bash
docker compose up -d --build
docker compose exec app npx prisma db push
# Tùy chọn nạp dữ liệu demo:
docker compose exec app npm run db:seed
```

- Truy cập `http://localhost:3003`
- Volume `erpirr_db` giữ `prisma/dev.db`, volume `erpirr_uploads` giữ file chứng từ.
- Nhớ đổi `SESSION_SECRET` trong `docker-compose.yml` trước khi dùng thật.

## 4. Hosting serverless (Vercel / Cloud Run / Netlify...) nếu cần

Code hiện tại dùng **SQLite + lưu file trên đĩa cục bộ**, nên **không chạy trực tiếp trên serverless** (ổ đĩa không bền). Khi cần hosting serverless/cloud:

1. **Chuyển DB sang PostgreSQL** (Neon / Supabase / RDS):
   - Đổi `datasource db { provider = "postgresql" }` trong `prisma/schema.prisma`.
   - Đặt `DATABASE_URL` kết nối Postgres.
   - Chạy `npx prisma migrate dev --name init` (hoặc `npx prisma db push`) rồi seed dữ liệu địa giới/danh mục nếu cần.
   - Nếu đã có dữ liệu SQLite thật, cần script chuyển dữ liệu (không dùng chung file `dev.db`).
2. **Chuyển lưu file sang object storage** (S3 / R2 / Supabase Storage): thay `src/lib/storage.ts` và route `/api/files/[...path]` bằng SDK storage; DB chỉ lưu `receiptPath`.
3. **Biến môi trường bắt buộc**: `DATABASE_URL`, `SESSION_SECRET`, `SESSION_COOKIE_SECURE=true`.
4. **Lưu ý:** Prisma trên serverless cần connection pooler (Neon/Supabase pooler); SQLite tuyệt đối không dùng trên serverless.

## 5. Checklist bảo mật & vận hành trước khi dùng thật

- [ ] Đổi `SESSION_SECRET` dài, ngẫu nhiên (>= 32 ký tự), không commit lên git.
- [ ] Đổi mật khẩu toàn bộ tài khoản demo / tạo user thật.
- [ ] Bật HTTPS và đặt `SESSION_COOKIE_SECURE=true`.
- [ ] `prisma/dev.db` và `storage/uploads` đã được `.gitignore`.
- [ ] Cấu hình backup tự động và thử khôi phục (SQLite: copy `dev.db` + uploads; PostgreSQL: `pg_dump` đẩy R2).
- [ ] Chuyển PostgreSQL sớm (trước khi đông người dùng/ghi đồng thời); sau đó migrate tiền từ `Float` → `Decimal`/`BigInt`.
- [ ] Ảnh/file lớn từ mobile: **không** upload qua Server Action (giới hạn 1MB, giữ RAM) → dùng presigned URL R2/S3 hoặc Route Handler + `Idempotency-Key`.
- [ ] Giữ guard `PENDING` trong transaction + unique `WalletTransaction(refType, refId, type)` trước khi chạy đa người dùng.
