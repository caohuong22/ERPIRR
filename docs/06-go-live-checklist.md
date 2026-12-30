# Checklist Go-Live & Vận hành (P0 + P1)

> Tài liệu thực chiến để đưa ERPIRR từ môi trường demo (SQLite local) lên chạy thật trên VPS/HTTPS.
> Liên quan: [03-deployment.md](03-deployment.md) · [04-cau-truc-va-bieu-do-logic.md](04-cau-truc-va-bieu-do-logic.md)

---

## 1. P0 — Bắt buộc trước khi dùng thật

### 1.1 Chuyển PostgreSQL 16 (giữ kiểu `Float` ở bước 1)

Môi trường dev hiện tại không có sẵn PostgreSQL nên cutover được chuẩn bị sẵn bằng script; khi có server Postgres chỉ cần chạy:

```bash
# 1) Đổi provider sqlite -> postgresql (tự lưu schema.prisma.bak)
npm run db:provider -- postgres

# 2) Đặt DATABASE_URL trong .env
# DATABASE_URL="postgresql://erpirr:MatKhauManh@127.0.0.1:5432/erpirr?schema=public"

# 3) Đồng bộ schema + seed dữ liệu nền (chỉ dùng cho môi trường mới)
npx prisma db push
npm run db:seed

# 4) Muốn quay lại SQLite dev: npm run db:provider -- sqlite
npm run db:provider   # xem provider hiện tại
```

- Dữ liệu thật đang nằm ở SQLite: cần xuất/nhập riêng (ETL) hoặc dựng Postgres sạch rồi nhập lại danh mục + dự án; **không** copy file `dev.db`.
- Sau khi Postgres chạy ổn định mới làm **bước 2: migrate tiền `Float → Decimal`/`BigInt`** (rà soát `format.ts`, domain math, test) — chưa làm trong đợt này.
- Nên dùng `npx prisma migrate deploy` khi đã chuyển sang quy trình migration chính thức.

### 1.2 Backup & khôi phục

```bash
npm run backup
```

- Tự nhận diện `DATABASE_URL`:
  - `file:...` → copy `prisma/dev.db` ra `storage/backups/erpirr-sqlite-<timestamp>.db`.
  - `postgresql://...` → gọi `pg_dump --format=custom` ra `storage/backups/erpirr-postgres-<timestamp>.dump`.
- Nếu cấu hình `R2_*` → tự upload backup lên `backups/<file>` trên R2.
- Giữ lại `BACKUP_KEEP` bản gần nhất (mặc định 14); đổi thư mục bằng `BACKUP_DIR`.
- Cron gợi ý trên VPS (02:00 hằng đêm):
  ```
  0 2 * * * cd /opt/erpirr && /usr/bin/npm run backup >> /var/log/erpirr-backup.log 2>&1
  ```
- Khôi phục Postgres: `pg_restore --clean --if-exists --dbname "<DATABASE_URL>" <file>.dump`.
- Kiểm tra định kỳ: restore thử sang DB tạm, xác nhận có dữ liệu trước khi tin tưởng backup.

### 1.3 Cloudflare R2 / S3 — upload ảnh trực tiếp bằng presigned URL

Thiết lập trong `.env`:

```env
R2_ACCOUNT_ID="<account-id>"
R2_ACCESS_KEY_ID="<access-key>"
R2_SECRET_ACCESS_KEY="<secret-key>"
R2_BUCKET="erpirr-files"
# Tùy chọn cho MinIO/S3 khác:
# R2_ENDPOINT="https://s3.example.com"
# R2_FORCE_PATH_STYLE="true"
```

Luồng hoạt động:
1. Điện thoại gọi `POST /api/uploads/presign` (có phiên đăng nhập) → server kiểm tra MIME (JPG/PNG/WEBP/PDF), dung lượng ≤ 8MB, sinh key `claims/<uuid>.<ext>`.
2. Nếu đã cấu hình R2 → trả **presigned PUT URL** (hết hạn 5 phút); trình duyệt/điện thoại `PUT` file trực tiếp lên R2.
3. Nếu chưa cấu hình R2 → trả `{ mode: "local" }`, client fallback sang `POST /api/uploads/receipt` (lưu `storage/uploads/claims`).
4. Server Action tạo phiếu chi nhận `receiptPath`, xác minh key đúng định dạng + tồn tại (local `access` hoặc R2 `HeadObject`).
5. Xem chứng từ qua `/api/files/claims/<file>`: có R2 → redirect sang presigned GET (5 phút); local → đọc file an toàn.

> Chưa có tài khoản R2 thật để test đường R2; nhánh local fallback đã được test end-to-end. Khi có R2 chỉ cần điền env và thử upload 1 ảnh.

### 1.4 VPS + HTTPS + Next.js standalone

```bash
NEXT_STANDALONE=true npm run build
cp -r public .next/standalone/ 2>/dev/null || true
mkdir -p .next/standalone/.next && cp -r .next/static .next/standalone/.next/
node .next/standalone/server.js   # PM2 hoặc systemd
```

- `next.config.ts` bật `output: "standalone"` khi `NEXT_STANDALONE=true`; đồng thời gắn sẵn security headers: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` (camera/geolocation cho self) và header `no-cache` cho `/sw.js`.
- **Bắt buộc HTTPS** (Caddy/Nginx + Let's Encrypt) vì PWA/Service Worker, GPS và camera trình duyệt chỉ hoạt động đầy đủ trên secure context; đặt `SESSION_COOKIE_SECURE="true"`.
- PWA cần test cài đặt thật trên điện thoại (Android Chrome + iOS Safari “Thêm vào màn hình chính”).

### 1.5 Bảo mật

- [ ] `SESSION_SECRET` ≥ 32 ký tự ngẫu nhiên (code sẽ **throw** ở production nếu thiếu hoặc quá ngắn).
- [ ] Đổi mật khẩu tài khoản demo: đặt `SEED_DEMO_PASSWORD` trước khi seed, hoặc đổi trực tiếp trong DB/qua script quản trị.
- [ ] `SESSION_COOKIE_SECURE=true`; firewall chỉ mở 80/443 (+ SSH); PostgreSQL chỉ nghe `127.0.0.1`.
- [ ] Đăng nhập đã có rate-limit: sai 5 lần / email → khóa 10 phút (in-memory, 1 instance).
- [ ] Đổi mật khẩu qua `npm run user:password` tự tăng `User.sessionVersion` → mọi phiên đăng nhập cũ bị vô hiệu hóa ngay.
- [ ] `GET /api/files/[...path]` yêu cầu phiên đăng nhập (trả 401 nếu chưa đăng nhập).
- [ ] `next.config.ts` gắn Content-Security-Policy cùng các security header khác.
- [ ] Không commit `.env`; `prisma/dev.db`, `storage/uploads`, `storage/backups` nằm ngoài git.
- [ ] Đã chuyển toàn bộ xuất/nhập Excel sang `exceljs` (bỏ `xlsx`). Các advisory của `unzipper`/`uuid` (trong `exceljs`) và `deepmerge-ts`/`effect` (trong Prisma CLI) đã được xử lý bằng `overrides` trong `package.json` (`npm audit` = 0 lỗ hổng). Khi nâng cấp `exceljs`/Prisma cần rà soát lại các override này.

### 1.6 Dữ liệu thật & huấn luyện

- [ ] Nhập danh mục vật tư / quy cách quy đổi / Kit BOM thật (hoặc file Excel chuẩn).
- [ ] Nhập khách hàng, nhà cung cấp, dự án + gán địa giới 34 tỉnh/3.321 xã + GPS.
- [ ] Phân công thành viên `ProjectMember` cho từng dự án (bắt buộc với vai trò DESIGN / PM_SITE / OM_TECH vì đã bật phân quyền theo công trình).
- [ ] Chốt định mức BOQ, trần ngân sách, ví kỹ sư + hạn mức, thư viện mục chi & nội dung chi.
- [ ] Tập huấn: kỹ sư hiện trường dùng `/m` (PWA) + duyệt Telegram; kế toán/giám đốc dùng Smart Grid PC.

### 1.7 Bộ artifacts triển khai đã có sẵn

| Artifact | Mục đích |
|---|---|
| `GET /api/health` | Healthcheck DB cho Caddy/PM2/Docker/monitoring (`{ok:true, db:"up"}` hoặc 503) |
| `npm run user:password -- <email> <mk-mới>` | Đổi mật khẩu tài khoản (hash scrypt + AuditLog), dùng để thay mật khẩu demo |
| `deploy/Caddyfile` | Reverse proxy HTTPS tự động (Let's Encrypt) |
| `deploy/ecosystem.config.cjs` | PM2 config chạy `.next/standalone/server.js` trên VPS native |
| `deploy/erpirr.service` | systemd unit (Ubuntu/Debian) |
| `Dockerfile.prod` + `docker-compose.prod.yml` | Phương án Docker: PostgreSQL 16 + app standalone (tự đổi provider Postgres trong image) + Caddy HTTPS |
| `scripts/switch-postgres.mjs`, `scripts/backup-db.mjs` | Đổi provider & backup |
| `.github/workflows/ci.yml` | CI: `npm ci` → `prisma generate` → typecheck → test → build trên mỗi push/PR |
| `vitest.config.ts` + `src/**/__tests__/*.test.ts` | Unit test cho domain math/finance, BOQ allowance, ví tạm ứng (`wallet-core`), xuất/nhập/điều chuyển kho, phân quyền công trình |

**Chạy nhanh trên VPS native (khuyến nghị VPS ≤ 4GB):**

```bash
git clone ... /opt/erpirr && cd /opt/erpirr
npm ci
# .env: DATABASE_URL Postgres, SESSION_SECRET >= 32 ký tự, SESSION_COOKIE_SECURE=true, R2_* ...
npm run db:provider -- postgres
npx prisma db push
npm run db:seed            # chỉ lần đầu nếu dùng dữ liệu mẫu
NEXT_STANDALONE=true npm run build
mkdir -p .next/standalone/.next && cp -r .next/static .next/standalone/.next/static && cp -r public .next/standalone/public
sudo cp deploy/erpirr.service /etc/systemd/system/ && sudo systemctl enable --now erpirr
# Caddy: caddy reverse-proxy --from erp.congty.vn --to 127.0.0.1:3000 (hoặc dùng deploy/Caddyfile)
curl -fsS https://erp.congty.vn/api/health
npm run user:password -- director@erpirr.vn "<mat-khau-manh>"
```

**Chạy nhanh bằng Docker production:**

```bash
# Tạo .env: POSTGRES_PASSWORD, SESSION_SECRET, DOMAIN (+ R2_/TELEGRAM_ tùy chọn)
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml exec app sh -c "node node_modules/prisma/build/index.js db push --skip-generate"
# Seed lần đầu (tùy chọn):
docker compose -f docker-compose.prod.yml exec app sh -c "node node_modules/tsx/dist/cli.mjs prisma/seed.ts"
```

---

## 2. P1 — Đã triển khai trong đợt này

### 2.1 Telegram Bot duyệt 1 chạm

Cấu hình `.env`:

```env
TELEGRAM_BOT_TOKEN="123456:ABC..."
TELEGRAM_CHAT_ID="-1001234567890,-1009876543210"   # nhiều chat, cách nhau dấu phẩy
TELEGRAM_WEBHOOK_SECRET="<chuoi-bi-mat>"
TELEGRAM_CHAT_USER_MAP='{"-1001234567890":"director@erpirr.vn","-1009876543210":"accounting@erpirr.vn"}'
TELEGRAM_ADMIN_EMAIL="director@erpirr.vn"          # fallback nếu chat không có trong map
# Nhóm chat nhiều người duyệt — map theo Telegram user ID (ưu tiên cao hơn chat map):
# TELEGRAM_USER_MAP='{"123456789":"director@erpirr.vn","987654321":"accounting@erpirr.vn"}'
```

> Khi cấu hình `TELEGRAM_USER_MAP`, chỉ đúng user Telegram ID có trong map mới được duyệt; thành viên khác trong cùng nhóm chat bấm nút sẽ bị từ chối.

Đăng ký webhook (domain HTTPS công khai):

```bash
curl "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook" \
  -d "url=https://erp.example.com/api/telegram/webhook" \
  -d "secret_token=<TELEGRAM_WEBHOOK_SECRET>"
```

Luồng:
- Có đề xuất tạm ứng / phiếu chi mới → bot gửi tin kèm nút **Duyệt / Từ chối**; tạm ứng được duyệt → nút **Giải ngân**.
- Bấm nút → Telegram gọi webhook (kiểm tra `X-Telegram-Bot-Api-Secret-Token`) → xác định người duyệt theo `TELEGRAM_CHAT_USER_MAP` (fallback `TELEGRAM_ADMIN_EMAIL` → Giám đốc đầu tiên) → gọi `wallet-core` (cùng guard `PENDING` + transaction + AuditLog như trên web) → sửa tin nhắn thành kết quả.
- Lệnh trong chat: `/duyet <mã phiếu>`, `/tuchoi <mã phiếu> <lý do>`, `/giaingan <mã tạm ứng>` (VD `/duyet CT-2026-00001`, `/tuchoi UT-2026-00001 Thiếu chứng từ`); lệnh khác → bot báo số phiếu đang chờ.
- Vai trò vẫn được kiểm tra trong core: chỉ DIRECTOR duyệt tạm ứng; ACCOUNTING giải ngân; DIRECTOR/ACCOUNTING duyệt chi.
- Chat không có trong map / user không đủ quyền / Telegram user không có trong `TELEGRAM_USER_MAP` (khi đã cấu hình map này) → bot trả lời từ chối, dữ liệu không đổi.

### 2.2 Phân quyền theo công trình (project-scoped)

- Vai trò **điều phối toàn cục**: DIRECTOR, ACCOUNTING, WAREHOUSE, SALES → xem/tác động mọi dự án.
- Vai trò **hiện trường**: DESIGN, PM_SITE, OM_TECH → chỉ thấy và thao tác trên dự án có trong `ProjectMember`:
  - Danh sách dự án, Dashboard, `/m/du-an`, `/m/chi-phi`, `/m/ghi-nhat` chỉ hiện dự án được phân công.
  - `/projects/[id]`, `/m/du-an/[id]` trả 404 nếu không phải thành viên.
  - Chặn tạo DSR, khai báo chi, đề xuất tạm ứng, BOQ/Zone/Task/VO/Hợp đồng, import BOQ, QA/QC, ticket bảo hành… trên dự án không thuộc phân công.
  - PM_SITE chỉ được thêm/gỡ thành viên với dự án mình giữ vai trò PM trong `ProjectMember`; Giám đốc luôn được.
- Seed đã tự phân công 7 tài khoản demo vào 2 dự án mẫu. Với dữ liệu thật: phải phân công thành viên trước khi giao việc cho DESIGN/PM_SITE/OM_TECH.

### 2.3 Offline nhẹ + ảnh watermark GPS

- **Ảnh chứng từ & ảnh hiện trường**: ảnh chụp ở `/m/chi-phi` (chứng từ) và `/m/ghi-nhat` (ảnh DSR) được vẽ lại trên Canvas (tối đa 1600px, JPEG ~86%): chèn thanh thông tin thời gian `ERPIRR · dd/mm/yyyy hh:mm` + toạ độ `GPS: lat, lng` (hoặc “không có tín hiệu”) rồi mới upload vào thư mục `claims/` hoặc `dsr/`. Có checkbox bật/tắt watermark.
- **DSR có ảnh + duyệt DSR**: DSR tạo bởi Giám đốc tự `APPROVED`; vai trò khác (PM_SITE) tạo ở `SUBMITTED`; trên `/site-work` có nút **Duyệt DSR** (DIRECTOR/PM_SITE được phân công), lưu `approvedBy/approvedAt` + AuditLog, ảnh hiện trường mở qua `/api/files/dsr/...`.
- **Khóa kỳ lương**: mục “Khóa kỳ lương” trên `/site-work` — DIRECTOR/ACCOUNTING khóa tháng `YYYY-MM`, Giám đốc mở khóa. Khi kỳ đã khóa, mọi DSR/chấm công có ngày trong tháng đó bị chặn tạo mới (kể cả từ mobile/offline sync).
- **Hàng đợi ngoại tuyến** (`Dexie/IndexedDB`, DB `erpirr-offline`, bảng `outbox`):
  - Khi mất mạng (hoặc lỗi mạng khi gửi) phiếu chi / DSR mobile được lưu vào outbox (kèm file ảnh đã watermark nếu có) và hiệp sĩ đồng bộ `OfflineSync` (gắn ở `/m/layout`) hiển thị badge “N bản ghi chờ đồng bộ”.
  - Khi có mạng (`online` event / kiểm tra mỗi 20s / mở lại `/m`) → tự upload lại chứng từ rồi gọi lại Server Action với **`idempotencyKey`** = id outbox.
  - Server lưu `IdempotencyKey` trong transaction tạo phiếu chi/DSR; gửi trùng (retry, replay) trả `{ ok: true }` mà không tạo bản ghi thứ 2.
- Giới hạn: hàng đợi chỉ hoạt động trong trình duyệt đang dùng (chưa có background sync khi đóng hẳn app); chưa hỗ trợ offline cho PC; ảnh gốc không được giữ lại sau khi watermark.

### 2.4 Mua hàng PO/MR & Bảo hành/ServiceTicket & Báo cáo

- **`/procurement`** (menu *Mua hàng & PO*):
  - Nhà cung cấp (`Supplier` + tạo mới mã `NCC-xxx`).
  - **MR** (`MaterialRequest`): tạo nhiều dòng vật tư theo dự án, tự đối chiếu định mức BOQ còn lại (`overBoqFlag`), Smart Grid + Xuất Excel.
  - **PO** (`PurchaseOrder`): tạo đơn theo NCC / dự án / MR (nhiều dòng, tính tổng tiền, đánh dấu MR `APPROVED`), Smart Grid + drawer.
  - **Nhập kho theo PO**: nút “Nhập kho đủ” trên dòng PO → transaction tạo phiếu `GRN_PO` (`NK-...`, `referenceDocNo = poNo`), cộng `StockBalance` kho đích, cập nhật `receivedBaseQty`, PO `RECEIVED`, ghi AuditLog. Trong drawer PO có form **Nhập kho một phần**: nhập số lượng từng dòng → PO `PARTIAL_RECEIVED` cho tới khi đủ thì `RECEIVED`.
  - **Công nợ NCC / hóa đơn đầu vào**: form ghi nhận hóa đơn NCC (`PurchaseInvoice`: số HĐ, NCC, dự án/PO tùy chọn, giá trị, hạn thanh toán) + grid công nợ (Giá trị / Đã trả / Còn nợ, lọc/gom nhóm/xuất Excel/bộ lọc đã lưu); nút **Thanh toán đủ** (DIRECTOR/ACCOUNTING) tạo `SupplierPayment` (mã `SPAY-...`), cập nhật `paidAmount` & trạng thái `UNPAID → PARTIAL_PAID → PAID` (có guard chống thanh toán vượt/ghi đồng thời). Ghi chú: công nợ NCC là sổ theo dõi nội bộ, chưa tự sinh `Payment OUTBOUND_AP` vào dòng tiền dự án.
- **`/warranty`** (menu *Bảo hành & Dịch vụ O&M*):
  - Tạo `WarrantyRecord` theo hợp đồng (thời hạn, chu kỳ bảo trì, lần PM kế tiếp).
  - Tạo `ServiceTicket` (mã `ST-...`, loại bảo hành / bảo trì / dịch vụ thu phí) và xử lý hoàn tất (`RESOLVED`, chi phí vật tư, phí thu) qua drawer.
  - Smart Grid + lọc/gom nhóm + Excel; có AuditLog.
- **Báo cáo Excel**: nút “Xuất Excel P&L dự án” ở Dashboard → `GET /api/reports/projects/export` (yêu cầu đăng nhập, chỉ xuất các dự án người dùng được xem, gồm dòng TỔNG CỘNG). Toàn bộ xuất Excel từ Smart Grid đi qua Route Handler `POST /api/export/xlsx` (exceljs chạy server, client tải file .xlsx).
- **Bộ lọc đã lưu (SavedView) cho mọi Smart Grid**: Kho (tồn kho/BOQ/phiếu kho), Ví (5 grid), Nhân công, QA/QC, Bảng công, PO/MR/Công nợ NCC, Bảo hành/Ticket — lưu tìm kiếm + bộ lọc + gom nhóm + sắp xếp + ẩn/hiện cột theo user, có cờ chia sẻ.

### 2.5 Còn nợ (ghi nhận sau đợt này)

- Background Sync thực sự khi **đóng hẳn trình duyệt/app** (hiện offline queue đồng bộ khi app `/m` còn mở / được mở lại); chưa giữ lại ảnh gốc sau watermark.
- Công nợ NCC chưa tự sinh bút toán `Payment` dòng tiền dự án; chưa có hóa đơn đầu vào/đối chiếu công nợ theo hợp đồng.
- Chưa chạy thật PostgreSQL/R2 trên server (xem mục 1.1, 1.3); chưa có ETL dữ liệu SQLite thật → Postgres; chưa migrate tiền `Float → Decimal/BigInt`.
- Đã xử lý advisory `npm audit` bằng `overrides` (unzipper/uuid cho exceljs; deepmerge-ts/effect cho @prisma/config); khi nâng cấp Prisma lên 7+/exceljs cần bỏ override tương ứng và kiểm tra lại.
- Hạ tầng nâng cao: Redis rate-limit đa instance, monitoring tập trung, Playwright E2E, test tích hợp với PostgreSQL thật.
