# ERPIRR — Cấu trúc dự án & Biểu đồ logic

> Tài liệu tổng hợp cấu trúc thư mục, kiến trúc và các luồng logic chính của codebase ERPIRR tại thời điểm hiện tại.
> Liên quan: [01-system-blueprint.md](01-system-blueprint.md) · [02-database-schema.md](02-database-schema.md) · [03-deployment.md](03-deployment.md)

---

## 1. Tổng quan công nghệ

| Thành phần | Công nghệ / Phiên bản |
|---|---|
| Framework | Next.js 16.5.1 (App Router, Server Components, Server Actions) |
| UI | React 19.3, Tailwind CSS 4, Lucide Icons, **TanStack Table 8.21.3** (Smart Grid) |
| Ngôn ngữ | TypeScript 5.9 (strict) |
| ORM / DB | Prisma 6.19.3 + SQLite (`prisma/dev.db`), sẵn sàng chuyển PostgreSQL |
| Validate | Zod 4 |
| Import Excel | `xlsx` 0.18.5 |
| Auth | Cookie phiên ký HMAC-SHA256 (`erpirr_session`), mật khẩu hash `scrypt` |
| Test | Vitest 5 (domain math + project finance) |
| Lưu file | Ổ đĩa cục bộ (`UPLOAD_DIR`, mặc định `storage/uploads`) |
| Triển khai | Local / VPS / Docker; hosting serverless cần PostgreSQL + object storage |

### Bản đồ route

| Route | Loại | Mô tả |
|---|---|---|
| `/login` | Page công khai | Đăng nhập |
| `/` | Page (bảo vệ) | Dashboard P&L, dòng tiền, dự án, DSR gần nhất |
| `/projects` | Page (bảo vệ) | **Smart Grid dự án** (TanStack Table): tìm không dấu, lọc, gom nhóm, rollup tài chính, xuất Excel, click dòng mở Side Drawer; tạo khách hàng/dự án |
| `/projects/[id]` | Page (bảo vệ) | Hồ sơ dự án: 4 tab Khảo sát/Zone, BOQ & rã Kit, Hợp đồng/VO/WBS/QAQC, Ngân sách/P&L/Dòng tiền |
| `/site-work` | Page (bảo vệ) | Báo cáo thi công hằng ngày (DSR), chấm công, chi phí hiện trường |
| `/workforce` | Page (bảo vệ) | Nhân công, thợ thời vụ, thầu phụ, giao khoán, lương/tạm ứng |
| `/warehouse` | Page (bảo vệ) | Kho, quy đổi Cuộn↔Mét, Kit BOM, đối soát định mức BOQ |
| `/wallet` | Page (bảo vệ) | Ví tạm ứng kỹ sư, khai báo chi, thư viện mục chi/nội dung chi |
| `/qaqc` | Page (bảo vệ) | Biểu mẫu QA/QC MEPF (Submittal, MIR, WIR, Pressure Test, Commissioning, Handover) |
| `/m` | Page mobile (PWA) | Tổng quan hiện trường: ví, chờ duyệt, dự án được phân công, lối tắt |
| `/m/du-an`, `/m/du-an/[id]` | Page mobile | Danh sách dự án gợi ý 4 tầng (GPS → phân công → gần đây → tìm không dấu) & chi tiết dự án |
| `/m/ghi-nhat` | Page mobile | Ghi DSR + chấm công nhiều thợ/ca (ca sáng/chiều/cả ngày, thêm cả tổ) |
| `/m/chi-phi` | Page mobile | Khai báo chi: Quick Chips, gợi ý nội dung chi, chụp ảnh chứng từ |
| `/m/vi` | Page mobile | Ví của tôi: số dư, đề xuất tạm ứng, phiếu chi, sao kê |
| `/api/geo/communes` | API GET | Danh sách xã/phường theo `provinceCode` |
| `/api/geo/alias` | API GET | Tìm tên tỉnh/quận/huyện cũ → gợi ý tỉnh mới |
| `/api/boq-template` | API GET | Tải file Excel mẫu import BOQ |
| `/api/files/[...path]` | API GET | Serve file chứng từ đã upload (chặn path traversal) |
| `/api/uploads/receipt` | API POST | Route Handler upload chứng từ mobile (≤ 8MB, ảnh/PDF) → `storage/uploads/claims` |
| `/api/timesheets/export` | API GET | Xuất Excel bảng công tháng (lọc theo `month=YYYY-MM`, `projectId`), yêu cầu đăng nhập |
| `/procurement` | Page (bảo vệ) | Nhà cung cấp, MR (đối chiếu BOQ), PO, nhập kho theo PO — Smart Grid + Excel |
| `/warranty` | Page (bảo vệ) | Hồ sơ bảo hành, ticket sửa chữa/bảo trì/dịch vụ, xử lý hoàn tất — Smart Grid + Excel |
| `/api/uploads/presign` | API POST | Xin presigned PUT URL (R2/S3) hoặc `mode: local` fallback; kiểm tra MIME & ≤ 8MB |
| `/api/telegram/webhook` | API POST | Webhook Telegram (xác thực secret, chat→user map, nút Duyệt/Từ chối/Giải ngân) |
| `/api/reports/projects/export` | API GET | Xuất Excel P&L tổng hợp các dự án người dùng được xem |
| `/api/export/xlsx` | API POST | Xuất Excel server-side (exceljs) cho mọi Smart Grid: nhận headers + rows đã lọc |
| `/api/health` | API GET | Healthcheck DB cho Caddy/PM2/Docker (`{ok, db}`) |
| `/manifest.webmanifest` | Metadata route | Web App Manifest PWA (`start_url: /m`, icons 192/512) |
| `/sw.js` | Static (public) | Service Worker: network-first trang `/m`, cache-first tài nguyên tĩnh, bỏ qua `/api` & RSC |

---

## 2. Cấu trúc thư mục dự án

```text
ERPIRR/
├─ prisma/
│  ├─ schema.prisma                # Toàn bộ mô hình dữ liệu
│  ├─ seed.ts                      # Seed idempotent: địa giới, user, ví, dự án mẫu...
│  ├─ dev.db                       # SQLite local (gitignore)
│  └─ data/
│     ├─ vn-provinces.json         # 34 tỉnh/TP mới (kèm shortCode)
│     ├─ vn-communes.json          # 3.321 xã/phường/đặc khu
│     └─ vn-old-aliases.json       # 1.502 alias tên tỉnh/quận/huyện cũ
│
├─ src/
│  ├─ app/
│  │  ├─ layout.tsx                # Root layout (html/body, metadata)
│  │  ├─ globals.css               # Tailwind + @media print
│  │  ├─ login/page.tsx            # Trang đăng nhập (?next=... quay lại trang mong muốn)
│  │  ├─ manifest.ts               # Web App Manifest PWA (start_url /m, icons, shortcuts)
│  │  ├─ m/                        # Mobile PWA (max-w-md, bottom nav 5 mục)
│  │  │  ├─ layout.tsx             # Kiểm tra session → /login?next=/m + PwaRegister
│  │  │  ├─ page.tsx               # Tổng quan mobile: ví, chờ duyệt, dự án phân công
│  │  │  ├─ du-an/page.tsx         # Danh sách dự án + gợi ý 4 tầng
│  │  │  ├─ du-an/[id]/page.tsx    # Chi tiết dự án mobile (tài chính, BOQ, DSR, ví, VO)
│  │  │  ├─ ghi-nhat/page.tsx      # Ghi DSR + chấm công nhiều thợ/ca
│  │  │  ├─ chi-phi/page.tsx       # Khai báo chi + Quick Chips + chụp ảnh chứng từ
│  │  │  └─ vi/page.tsx            # Ví của tôi + đề xuất tạm ứng
│  │  ├─ auth-actions.ts           # loginAction / logoutAction
│  │  ├─ (app)/
│  │  │  ├─ layout.tsx             # Chặn chưa đăng nhập + bọc ErpShell
│  │  │  ├─ page.tsx               # Dashboard P&L
│  │  │  ├─ projects/page.tsx
│  │  │  ├─ projects/[id]/page.tsx
│  │  │  ├─ site-work/page.tsx
│  │  │  ├─ workforce/page.tsx
│  │  │  ├─ warehouse/page.tsx
│  │  │  ├─ wallet/page.tsx
│  │  │  ├─ qaqc/page.tsx
│  │  │  ├─ procurement/page.tsx     # Mua hàng: NCC, MR (đối chiếu BOQ), PO, nhập kho theo PO
│  │  │  ├─ warranty/page.tsx        # Bảo hành & ServiceTicket
│  │  ├─ api/
│  │  │  ├─ geo/communes/route.ts
│  │  │  ├─ geo/alias/route.ts
│  │  │  ├─ boq-template/route.ts
│  │  │  ├─ files/[...path]/route.ts
│  │  │  ├─ timesheets/export/route.ts # Xuất Excel bảng công tháng (auth)
│  │  │  ├─ uploads/receipt/route.ts   # Route Handler upload chứng từ mobile (≤ 8MB)
│  │  │  ├─ uploads/presign/route.ts   # Presigned PUT URL cho R2/S3 (fallback local)
│  │  │  ├─ telegram/webhook/route.ts  # Telegram Bot duyệt 1 chạm
│  │  │  └─ reports/projects/export/route.ts # Xuất Excel P&L dự án
│  │  ├─ actions.ts                # Server actions: dự án, DSR, kho, QA/QC
│  │  ├─ project-actions.ts        # Server actions: Zone, BOQ, hợp đồng, VO, mốc, WBS, giao khoán
│  │  ├─ boq-actions.ts            # Server action: import BOQ Excel
│  │  ├─ workforce-actions.ts      # Server actions: thợ, thầu phụ, lương, KH, vật tư
│  │  ├─ wallet-actions.ts         # Server actions: ví tạm ứng, mục chi, nội dung chi
│  │  └─ collaboration-actions.ts  # Server actions: phân công, bình luận, lưu/xóa bộ lọc, tải dữ liệu Side Drawer
│  │  ├─ payroll-actions.ts        # Khóa / mở khóa kỳ lương
│  │  ├─ saved-view-actions.ts     # Lưu / áp dụng / xóa bộ lọc Smart Grid theo module
│  │  ├─ procurement-actions.ts    # NCC, MR, PO, nhập kho đủ/một phần theo PO, công nợ NCC
│  │  └─ warranty-actions.ts       # Hồ sơ bảo hành, ServiceTicket, hoàn tất ticket
│  │
│  ├─ components/                  # Client components (form, shell, tabs)
│  │  ├─ erp-shell.tsx             # Sidebar/mobile drawer + user + logout
│  │  ├─ login-form.tsx
│  │  ├─ project-create-form.tsx   # Tạo dự án + tỉnh/xã + alias + GPS
│  │  ├─ projects-smart-grid.tsx   # Smart Grid TanStack Table + lọc/gom nhóm/tổng + xuất Excel + bộ lọc đã lưu
│  │  ├─ project-drawer.tsx        # Side Drawer 7 tab: Tổng quan, BOQ, Thu chi, Nhật ký/VO, Bình luận, Phân công, Lịch sử
│  │  ├─ smart-grid.tsx            # Generic Smart Grid: tìm không dấu, lọc, gom nhóm, chọn dòng, bulk action, Excel, Drawer
│  │  ├─ warehouse-grids.tsx       # Tồn kho, đối soát định mức BOQ, phiếu kho
│  │  ├─ wallet-grids.tsx          # Tạm ứng, phiếu chi, chuyển quỹ, sổ cái ví, công nợ ví (duyệt 1 chạm/hàng loạt)
│  │  ├─ workforce-grid.tsx        # Nhân công + drawer lịch sử chấm công/phiếu lương
│  │  ├─ qaqc-grid.tsx             # Biên bản QA/QC + drawer payload kỹ thuật
│  │  ├─ timesheet-grid.tsx        # Bảng công V3 (nhiều thợ, ca làm việc)
│  │  ├─ mobile-projects-list.tsx  # Gợi ý dự án 4 tầng: GPS → phân công → gần đây → tìm không dấu
│  │  ├─ mobile-expense-form.tsx   # Khai báo chi mobile (Quick Chips, autocomplete, upload chứng từ)
│  │  ├─ mobile-dsr-form.tsx       # DSR mobile (nhiều thợ/ca, thêm cả tổ)
│  │  ├─ mobile-advance-form.tsx   # Đề xuất tạm ứng mobile
│  │  ├─ mobile-bottom-nav.tsx     # Bottom nav 5 mục cho /m
│  │  ├─ pwa-register.tsx          # Đăng ký Service Worker
│  │  ├─ void-action-form.tsx      # Form gọi server action trả void (toggle trạng thái thợ...)
│  │  ├─ offline-sync.tsx          # Hiển thị hàng đợi ngoại tuyến & tự đồng bộ
│  │  ├─ procurement-workspace.tsx # Form NCC/MR/PO + grid PO/MR + nhập kho theo PO
│  │  ├─ warranty-workspace.tsx    # Form bảo hành/ticket + grid ticket/hồ sơ bảo hành
│  │  ├─ payroll-lock-controls.tsx # Form khóa/mở khóa kỳ lương
│  │  ├─ project-tabs.tsx          # 4 tab dự án (client)
│  │  ├─ project-tab-forms.tsx     # Form Zone/BOQ/HĐ/VO/WBS/giao khoán
│  │  ├─ boq-import-form.tsx       # Upload Excel BOQ
│  │  ├─ dsr-form.tsx              # Form DSR + chấm công + chi phí
│  │  ├─ stock-movement-form.tsx   # Xuất/nhập/điều chuyển/thu hồi + cảnh báo BOQ
│  │  ├─ item-create-form.tsx
│  │  ├─ customer-create-form.tsx
│  │  ├─ workforce-forms.tsx
│  │  ├─ qaqc-form-creator.tsx
│  │  ├─ wallet-forms.tsx          # Tạm ứng/khai báo chi/chuyển quỹ/hoàn ứng/hạn mức
│  │  ├─ wallet-library.tsx        # Quản lý thư viện mục chi & nội dung chi
│  │  ├─ wallet-inline-actions.tsx # Nút duyệt/từ chối/giải ngân/chấp nhận
│  │  ├─ status-badge.tsx
│  │  └─ print-button.tsx
│  │
│  └─ lib/
│     ├─ db.ts                     # Prisma singleton
│     ├─ auth.ts                   # Session HMAC cookie, getSession, requireRole
│     ├─ audit.ts                  # writeAudit: ghi AuditLog (nhận tx để rollback cùng nghiệp vụ)
│     ├─ password.ts               # hashPassword/verifyPassword (scrypt)
│     ├─ roles.ts                  # Danh sách vai trò + nhãn tiếng Việt
│     ├─ project-roles.ts          # Vai trò trong dự án (PM/DESIGN/SUPERVISOR/...)
│     ├─ doc-number.ts             # nextDocNo (bộ đếm nguyên tử DocSequence)
│     ├─ boq.ts                    # recalc BOQ totals + computeProjectBoqAllowance
│     ├─ storage.ts                # saveUpload, uploadRoot
│     ├─ text.ts                   # normalizeText (bỏ dấu tiếng Việt)
│     ├─ telegram.ts               # Telegram Bot API: notify, inline buttons, edit message, callback
│     ├─ r2.ts                     # S3/R2 client: presigned PUT/GET, HeadObject
│     ├─ wallet-core.ts            # Core duyệt tạm ứng / giải ngân / duyệt chi (dùng chung web + Telegram)
│     ├─ project-access.ts         # Phân quyền theo công trình (ProjectMember) cho vai trò hiện trường
│     ├─ offline-queue.ts          # Dexie/IndexedDB outbox ngoại tuyến (CLAIM/DSR + file)
│     ├─ watermark.ts              # Canvas watermark thời gian/GPS lên ảnh chứng từ
│     ├─ upload-client.ts          # Upload chứng từ: presign R2 → PUT trực tiếp, fallback local
│     ├─ excel.ts                  # buildWorkbookBuffer (exceljs server-side)
│     ├─ export-client.ts          # downloadXlsx qua Route Handler /api/export/xlsx
│     ├─ format.ts                 # formatVnd, formatNumber, formatDateVi
│     ├─ queries/erp-queries.ts    # Toàn bộ query đọc cho các trang
│     └─ domain/
│        ├─ irrigation-math.ts     # Quy đổi UOM, rã Kit, tính lương ngày
│        ├─ project-finance.ts     # P&L, dòng tiền, budget variance
│        └─ __tests__/...
│
├─ scripts/
│  ├─ backup-db.mjs               # Backup SQLite/PostgreSQL (+ upload R2 tùy chọn)
│  └─ switch-postgres.mjs         # Đổi provider Prisma sqlite ↔ postgresql
├─ docs/
│  ├─ 01-system-blueprint.md
│  ├─ 02-database-schema.md
│  ├─ 03-deployment.md
│  ├─ 04-cau-truc-va-bieu-do-logic.md   # Tài liệu này
│  └─ 06-go-live-checklist.md           # Checklist P0/P1 go-live
├─ deploy/
│  ├─ Caddyfile                   # Reverse proxy HTTPS
│  ├─ ecosystem.config.cjs        # PM2 cho VPS native
│  └─ erpirr.service              # systemd unit
├─ Dockerfile / Dockerfile.prod / docker-compose.yml / docker-compose.prod.yml / .dockerignore
├─ public/
│  ├─ sw.js                       # Service Worker PWA mobile
│  └─ icons/icon-192.png, icon-512.png
├─ .env / .env.example / .gitignore
├─ next.config.ts / tsconfig.json / postcss.config.mjs
└─ package.json
```

---

## 3. Kiến trúc phân lớp & luồng request

```mermaid
flowchart LR
    Browser["Trình duyệt (Web responsive / Mobile web)"]
    Layout["(app)/layout.tsx<br/>getSession()"]
    Page["Server Component Page<br/>getDashboardOverview / getWalletWorkspace..."]
    Client["Client Component Form"]
    Action["Server Action<br/>requireRole → Zod → Prisma $transaction"]
    Query["erp-queries.ts<br/>Prisma read"]
    API["API Route<br/>/api/geo, /api/boq-template, /api/files"]
    DB[("SQLite (Prisma)<br/>prisma/dev.db")]
    Files[("Ổ đĩa uploads<br/>storage/uploads")]

    Browser -->|GET| Layout
    Layout -->|chưa đăng nhập| Login["/login"]
    Layout -->|hợp lệ| Page
    Page --> Query --> DB
    Page --> Client
    Client -->|POST Server Action| Action
    Action -->|requireRole| Session["auth.ts<br/>HMAC cookie + User"]
    Session --> DB
    Action -->|read/write + DocSequence| DB
    Action -->|save receipt| Files
    Action -->|revalidatePath| Page
    Browser -->|GET| API
    API --> DB
    API --> Files
    Browser -->|GET /api/files/*| API
```

### Luồng xác thực & phân quyền

```mermaid
flowchart TD
    A["Người dùng nhập email + mật khẩu"] --> B["loginAction (auth-actions.ts)"]
    B --> C["Zod validate"]
    C --> D["Tìm User theo email (active)"]
    D --> E{"verifyPassword<br/>scrypt + timingSafeEqual"}
    E -->|sai| F["Trả lỗi: Email hoặc mật khẩu không đúng"]
    E -->|đúng| G["createSession(user.id)<br/>token = payload + HMAC-SHA256"]
    G --> H["Set-Cookie erpirr_session<br/>HttpOnly, SameSite=lax, 7 ngày"]
    H --> I["redirect('/')"]
    I --> J["(app)/layout getSession()"]
    J --> K{"Cookie hợp lệ + user active?"}
    K -->|không| L["redirect('/login')"]
    K -->|có| M["Render ErpShell + page theo vai trò"]
    M --> N["Mỗi Server Action gọi requireRole([...])"]
    N --> O{"Vai trò được phép?"}
    O -->|không| P["Trả ACCESS_DENIED_MESSAGE"]
    O -->|có| Q["Thực thi nghiệp vụ + revalidatePath"]
```

---

## 4. Mô hình dữ liệu (ERD theo nhóm)

### 4.1 Hệ thống, địa giới, ví tạm ứng

```mermaid
erDiagram
    Province ||--o{ Commune : "có"
    Province ||--o{ OldAlias : "alias tên cũ"
    Province ||--o{ Project : "thuộc tỉnh"
    Commune ||--o{ Project : "thuộc xã/phường"
    User ||--o| EngineerWallet : "sở hữu ví"
    EngineerWallet ||--o{ CashAdvanceRequest : "đề xuất tạm ứng"
    EngineerWallet ||--o{ ExpenseClaim : "khai báo chi"
    EngineerWallet ||--o{ WalletTransaction : "sao kê"
    EngineerWallet ||--o{ WalletTransfer : "chuyển đi"
    EngineerWallet ||--o{ WalletTransfer : "nhận về"
    CashCategory ||--o{ CashCategory : "cha - con"
    CashCategory ||--o{ ExpenseClaim : "phân loại"
    CashCategory ||--o{ ExpenseContentTemplate : "gợi ý nội dung"

    Province {
        int code PK
        string name
        string codename
        string shortCode UK
    }
    Commune {
        int code PK
        string name
        int provinceCode FK
    }
    OldAlias {
        string id PK
        string keyword
        string keywordNormalized
        string type
        int provinceCode FK
    }
    User {
        string id PK
        string email UK
        string name
        string role
        string passwordHash
        bool isActive
    }
    EngineerWallet {
        string id PK
        string userId FK
        float balance
        float advanceLimit
    }
    CashCategory {
        string id PK
        string code UK
        string name
        string parentId FK
        string roleScope
        string keywords
        float defaultLimit
        bool isActive
    }
    ExpenseContentTemplate {
        string id PK
        string name
        string normalizedName UK
        string categoryId FK
        string keywords
        float defaultAmount
        bool isActive
    }
    CashAdvanceRequest {
        string id PK
        string requestNo UK
        string walletId FK
        string projectId FK
        float amount
        string status
        string approvedBy
        string disbursedBy
    }
    ExpenseClaim {
        string id PK
        string claimNo UK
        string walletId FK
        string projectId FK
        string categoryId FK
        float amount
        string receiptPath
        string status
        string projectExpenseId FK
    }
    WalletTransaction {
        string id PK
        string txnNo UK
        string walletId FK
        string type
        float amount
        float balanceAfter
        string refType
        string refId
    }
    WalletTransfer {
        string id PK
        string transferNo UK
        string fromWalletId FK
        string toWalletId FK
        float amount
        string status
    }
```

### 4.2 Dự án, BOQ, hợp đồng & kho

```mermaid
erDiagram
    Customer ||--o{ Project : "sở hữu"
    Project ||--o{ SiteSurvey : "khảo sát"
    Project ||--o{ IrrigationZone : "zone tưới"
    Project ||--o{ BoqVersion : "phiên bản BOQ"
    BoqVersion ||--o{ BoqSection : "hạng mục"
    BoqSection ||--o{ BoqLine : "dòng BOQ"
    BoqVersion ||--o{ BoqLine : "chứa"
    Item ||--o{ BoqLine : "vật tư"
    Item ||--o{ ItemKitComponent : "kit cha"
    Item ||--o{ ItemKitComponent : "linh kiện"
    Item ||--o{ ItemUomConversion : "quy đổi UOM"
    IrrigationZone ||--o{ BoqLine : "áp dụng"
    Project ||--o{ Contract : "hợp đồng"
    Contract ||--o{ PaymentMilestone : "mốc thanh toán"
    Contract ||--o{ VariationOrder : "phụ lục VO"
    VariationOrder ||--o{ VariationOrderLine : "chi tiết"
    Project ||--o{ ProjectBudget : "trần ngân sách"
    Project ||--o{ StockMovement : "phiếu kho"
    Warehouse ||--o{ StockMovement : "kho xuất"
    Warehouse ||--o{ StockMovement : "kho nhận"
    StockMovement ||--o{ StockMovementLine : "dòng vật tư"
    Item ||--o{ StockMovementLine : "vật tư"
    Warehouse ||--o{ StockBalance : "tồn kho"
    Item ||--o{ StockBalance : "tồn kho"
    Contract ||--o{ InvoiceIpc : "hóa đơn"
    Project ||--o{ Payment : "dòng tiền"
    Project ||--o{ ProjectExpense : "chi phí hiện trường"

    Project {
        string id PK
        string code UK
        string name
        string customerId FK
        int provinceCode FK
        int communeCode FK
        string addressDetail
        float lat
        float lng
        float siteRadiusM
        string segment
        string status
        float totalAreaM2
    }
    BoqVersion {
        string id PK
        string projectId FK
        int versionNo
        string title
        string status
        float totalCost
        float totalSellBeforeTax
        float vatAmount
        float totalSellAfterTax
        float marginPercent
    }
    BoqLine {
        string id PK
        string boqVersionId FK
        string sectionId FK
        string zoneId FK
        string itemId FK
        float qty
        float wastagePct
        float effectiveQty
        float unitCost
        float unitSellPrice
        float lineCost
        float lineTotal
    }
    StockMovement {
        string id PK
        string docNo UK
        string movementType
        string fromWarehouseId FK
        string toWarehouseId FK
        string projectId FK
        string status
        string overBoqApprovedBy
        string createdBy
    }
    StockBalance {
        string id PK
        string warehouseId FK
        string itemId FK
        string projectId
        float onHandBaseQty
        float reservedBaseQty
    }
    Item {
        string id PK
        string sku UK
        string name
        string itemType
        string category
        string baseUom
        float standardCost
        float listPrice
    }
```

> Ghi chú: các model `MaterialRequest`, `MaterialRequestLine`, `PurchaseOrder`, `PurchaseOrderLine`, `Supplier` đã có trong schema nhưng chưa có UI/action sử dụng (thuộc Phase sau).

### 4.3 Thi công, nhân công, QA/QC & bảo hành

```mermaid
erDiagram
    Project ||--o{ ProjectTask : "WBS"
    Project ||--o{ DailySiteReport : "DSR"
    DailySiteReport ||--o{ DailyWorkLog : "công tác"
    DailySiteReport ||--o{ LaborTimesheet : "chấm công"
    DailySiteReport ||--o{ ProjectExpense : "chi phí"
    ProjectTask ||--o{ DailyWorkLog : "cập nhật tiến độ"
    IrrigationZone ||--o{ DailyWorkLog : "zone"
    WorkItemCatalog ||--o{ DailyWorkLog : "đầu việc mẫu"
    Worker ||--o{ LaborTimesheet : "chấm công"
    Worker ||--o{ LaborAdvanceSettlement : "lương/tạm ứng"
    Project ||--o{ SubcontractOrder : "giao khoán"
    Subcontractor ||--o{ SubcontractOrder : "thầu phụ"
    SubcontractOrder ||--o{ SubcontractProgress : "nghiệm thu đợt"
    Project ||--o{ QaqcForm : "biên bản"
    Project ||--o{ WarrantyRecord : "bảo hành"
    WarrantyRecord ||--o{ ServiceTicket : "ticket"
    Project ||--o{ ExpenseClaim : "khai báo chi ví"

    DailySiteReport {
        string id PK
        string reportNo UK
        string projectId FK
        datetime reportDate
        string issuesBlockers
        string status
        string createdBy
    }
    DailyWorkLog {
        string id PK
        string dsrId FK
        string projectId FK
        string taskId FK
        string zoneId FK
        string workTitle
        float qtyDoneToday
        string uom
        string workStatus
    }
    ProjectTask {
        string id PK
        string projectId FK
        string phaseCode
        string title
        float targetQty
        float completedQty
        float progressPct
        string status
    }
    LaborTimesheet {
        string id PK
        string dsrId FK
        string projectId FK
        string workerId FK
        datetime workDate
        float workUnits
        float overtimeHours
        float computedLaborCost
    }
    QaqcForm {
        string id PK
        string formNo UK
        string projectId FK
        string zoneId FK
        string formType
        string title
        string formPayloadJson
        string status
    }
```

### 4.4 Bảo mật / tiện ích

- `DocSequence { key PK, value }`: bộ đếm sinh số chứng từ duy nhất (`XK`, `TH`, `NK`, `DC`, `DSR`, `CP`, `IPC`, `PT`, `VO`, `GK`, `PC`, `UT`, `CT`, `WT`, `CQ`, `CAT`, `PRJ-HCM-26`…).
- `WalletTransaction`: unique `(refType, refId, type)` chống ghi đúp sổ ví theo chứng từ nguồn.
- `WarrantyRecord` / `ServiceTicket`: mới có schema + seed mẫu, chưa có màn hình nghiệp vụ.

### 4.5 Cộng tác, phân công & lịch sử (bổ sung Giai đoạn 3)

```mermaid
erDiagram
    User ||--o{ ProjectMember : "được phân công"
    Project ||--o{ ProjectMember : "có thành viên"
    User ||--o{ Comment : "viết"
    Project ||--o{ Comment : "có bình luận"
    User ||--o{ SavedView : "lưu bộ lọc"
    User ||--o{ AuditLog : "thực hiện (actor)"

    ProjectMember {
        string id PK
        string projectId FK
        string userId FK
        string roleInProject
        string note
        string addedBy
    }
    Comment {
        string id PK
        string projectId FK
        string authorId FK
        string body
        datetime createdAt
    }
    SavedView {
        string id PK
        string userId FK
        string module
        string name
        bool isShared
        string configJson
    }
    AuditLog {
        string id PK
        string actorId FK
        string actorName
        string action
        string entityType
        string entityId
        string projectId
        string summary
        string metadataJson
    }
```

- `ProjectMember @@unique([projectId, userId])`: phân công kỹ sư vào dự án (PM, DESIGN, SUPERVISOR, ACCOUNTANT, WAREHOUSE, SALES, MEMBER). Người tạo dự án được tự động thêm vào vai trò PM/SALES.
- `Comment`: bình luận theo dự án; tác giả hoặc Giám đốc được xóa.
- `SavedView @@unique([userId, module, name])`: bộ lọc Smart Grid (`configJson` gồm `globalFilter`, `status`, `segment`, `province`, `grouping`, `sorting`, `columnVisibility`), có cờ chia sẻ.
- `AuditLog`: lịch sử thao tác (actor, action, entity, projectId, summary, metadataJson), ghi kèm transaction nghiệp vụ; chưa gắn FK Project để dùng được cho mọi module.

---

## 5. Biểu đồ logic nghiệp vụ

### 5.1 Ma trận vai trò (RBAC) — ai được làm gì

| Nhóm hành động | DIRECTOR | SALES | DESIGN | PM_SITE | WAREHOUSE | ACCOUNTING | OM_TECH |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| Tạo khách hàng / dự án | ✅ | ✅ |  |  |  |  |  |
| Zone / BOQ thủ công / Import BOQ / Task | ✅ |  | ✅ | ✅ |  |  |  |
| Hợp đồng | ✅ | ✅ |  |  |  |  |  |
| Mốc thanh toán | ✅ | ✅ |  |  |  | ✅ |  |
| Thu tiền mốc (IPC + Payment) | ✅ |  |  |  |  | ✅ |  |
| Phát sinh VO | ✅ | ✅ | ✅ | ✅ |  |  |  |
| Giao khoán / nghiệm thu đội khoán | ✅ |  |  | ✅ |  | ✅ |  |
| DSR (thi công ngày + chấm công) | ✅ |  |  | ✅ |  |  |  |
| QA/QC form | ✅ |  | ✅ | ✅ |  |  |  |
| Kho (xuất / nhập / điều chuyển / thu hồi) | ✅ |  |  |  | ✅ |  |  |
| Ghi đè vượt định mức BOQ | ✅ |  |  |  |  |  |  |
| Tạo vật tư mới | ✅ |  | ✅ |  | ✅ |  |  |
| Nhân công / thầu phụ / đầu việc mẫu | ✅ |  | ✅ | ✅ |  |  |  |
| Phiếu lương / tạm ứng công nhật | ✅ |  |  |  |  | ✅ |  |
| Đề xuất tạm ứng ví kỹ sư |  | ✅ | ✅ | ✅ |  |  |  |
| Duyệt / từ chối tạm ứng ví | ✅ |  |  |  |  |  |  |
| Giải ngân tạm ứng ví |  |  |  |  |  | ✅ |  |
| Khai báo chi ví |  | ✅ | ✅ | ✅ |  |  |  |
| Duyệt / từ chối phiếu chi ví | ✅ |  |  |  |  | ✅ |  |
| Ghi nhận hoàn ứng ví | ✅ |  |  |  |  | ✅ |  |
| Tạo lệnh chuyển quỹ | ✅ | ✅ | ✅ | ✅ |  |  |  |
| Xác nhận / từ chối chuyển quỹ | ✅ (hoặc người nhận) |  |  |  |  | ✅ |  |
| Cấu hình hạn mức ví | ✅ |  |  |  |  | ✅ |  |
| Thêm/ẩn mục chi (thư viện mục chi) | ✅ |  |  |  |  | ✅ |  |
| Thêm nội dung chi (thư viện gợi ý) | ✅ | ✅ | ✅ | ✅ |  | ✅ |  |
| Ẩn/bật nội dung chi | ✅ |  |  |  |  | ✅ |  |

### 5.2 Tạo dự án, địa giới mới & mã công trình V2

```mermaid
flowchart TD
    A["Mở form Tạo Dự án"] --> B["Chọn Tỉnh/TP mới<br/>(34 tỉnh)"]
    B --> C["GET /api/geo/communes?provinceCode=...<br/>đổ danh sách Xã/Phường"]
    D["Gõ tên tỉnh/quận/huyện cũ<br/>(VD: Thái Bình, Thủ Đức...)"] --> E["GET /api/geo/alias?q=...<br/>normalizeText không dấu"]
    E --> F["Chọn gợi ý → tự set Tỉnh/TP mới"]
    C --> G["Nhập tên, khách hàng, GPS, bán kính..."]
    F --> G
    G --> H["createProjectAction (DIRECTOR/SALES)"]
    H --> I["Zod validate + tìm Province & Commune<br/>kiểm tra commune thuộc province"]
    I --> J["yy = 2 số cuối năm hiện tại"]
    J --> K["nextDocNo key='PRJ-<shortCode>-<yy>', prefix='<shortCode>-<yy>'<br/>→ HCM-26-002"]
    K --> L["Tạo Project (SURVEYING) + provinceCode, communeCode,<br/>addressDetail, lat, lng, siteRadiusM"]
    L --> M["revalidatePath('/') & '/projects'"]
```

### 5.3 Import BOQ Excel & tính định mức BOQ

```mermaid
flowchart TD
    A["Upload file .xlsx ở tab BOQ"] --> B["importBoqExcelAction<br/>DIRECTOR / DESIGN / PM_SITE"]
    B --> C["Đọc sheet đầu bằng xlsx<br/>chuẩn hóa tiêu đề không dấu"]
    C --> D["Map cột: Hạng mục, Mã SKU, Số lượng,<br/>Hao hụt %, Đơn giá bán, Mã Zone"]
    D --> E{"Validate từng dòng"}
    E -->|lỗi| F["Trả danh sách lỗi (tối đa 6 dòng)"]
    E -->|hợp lệ| G["Transaction: tạo BoqVersion mới<br/>versionNo = max + 1, status DRAFT"]
    G --> H["Tạo/tái sử dụng BoqSection theo Hạng mục"]
    H --> I["Tạo BoqLine: effectiveQty = qty*(1+hao hụt),<br/>lineCost, lineTotal, kitSnapshotJson"]
    I --> J["recalculateBoqVersionTotals:<br/>totalCost, VAT 8%, margin"]
    J --> K["revalidatePath dự án + kho"]

    L["computeProjectBoqAllowance(projectId)"] --> M["Lấy BoqVersion mới nhất<br/>include lines + item.kitComponents"]
    M --> N["explodeBoqMaterialTakeoff()<br/>rã Kit + cộng hao hụt → allowedBaseQty"]
    N --> O["Cộng dồn StockMovementLine<br/>ISSUE_PROJECT (+) / RETURN_PROJECT (-)"]
    O --> P["Trả rows: allowed, issued, returned,<br/>remaining = allowed - issued + returned"]
```

### 5.4 Luồng kho: xuất / nhập / thu hồi / điều chuyển

```mermaid
flowchart TD
    A["StockMovementForm<br/>chọn loại phiếu, dự án, kho, vật tư, UOM, số lượng"] --> B["createStockMovementAction<br/>DIRECTOR / WAREHOUSE"]
    B --> C["Convert UOM → baseQty<br/>Nếu KIT: rã thành phần (quantityPerKit)"]
    C --> D{"Loại phiếu?"}
    D -->|ISSUE_PROJECT| E["Tính định mức BOQ còn lại<br/>theo từng itemId"]
    E --> F{"Vượt remaining?"}
    F -->|Có| G{"DIRECTOR + tích allowOverBoq?"}
    G -->|Không| H["Throw: Vượt định mức BOQ<br/>rollback toàn bộ transaction"]
    G -->|Có| I["Ghi overBoqApprovedBy = tên Giám đốc"]
    F -->|Không| J["Kiểm tra tồn kho nguồn đủ"]
    I --> J
    D -->|RETURN_PROJECT / GRN_PO| K["Không kiểm tra tồn nguồn"]
    D -->|TRANSFER| L["Kiểm tra kho nhận khác kho xuất<br/>+ tồn kho nguồn đủ"]
    J --> M["Transaction: nextDocNo(XK/TH/NK/DC)<br/>tạo StockMovement + lines"]
    K --> M
    L --> M
    M --> N["Cập nhật StockBalance:<br/>trừ kho xuất, cộng kho nhận"]
    N --> O["revalidatePath('/warehouse'), dự án"]
```

### 5.5 Ví tạm ứng kỹ sư (Imprest Ledger)

#### 5.5.1 Trạng thái & luồng chính

```mermaid
sequenceDiagram
    actor KS as Kỹ sư (PM_SITE/DESIGN/SALES)
    actor GD as Giám đốc (DIRECTOR)
    actor KT as Kế toán (ACCOUNTING)
    participant App as Hệ thống (Server Actions + DB)

    KS->>App: requestAdvanceAction(project, amount, purpose)
    App->>App: ensureWallet(userId), kiểm tra amount ≤ advanceLimit
    App-->>GD: CashAdvanceRequest UT-xxxx (PENDING)
    alt Giám đốc duyệt
        GD->>App: reviewAdvanceAction(APPROVE)
        App-->>App: status = APPROVED, approvedBy/At
        KT->>App: disburseAdvanceAction(requestId)
        App->>App: $transaction: status = DISBURSED<br/>Payment OUTBOUND_AP (targetType ENGINEER)<br/>WalletTransaction ADVANCE (+amount)<br/>wallet.balance += amount
    else Giám đốc từ chối
        GD->>App: reviewAdvanceAction(REJECT)
        App-->>KS: status = REJECTED + rejectReason
    end

    KS->>App: createExpenseClaimAction(project, category, amount, description, receipt)
    App->>App: Lưu file vào storage/uploads/claims<br/>ExpenseClaim CT-xxxx (PENDING)
    KT->>App: reviewExpenseClaimAction(APPROVE)
    App->>App: $transaction: ProjectExpense CP-xxxx (APPROVED)<br/>WalletTransaction EXPENSE (-amount)<br/>wallet.balance -= amount<br/>ExpenseClaim.status = APPROVED
    Note over App: Nếu số dư ví âm → kỹ sư đang chi tiền túi,<br/>công ty cần hoàn lại

    KT->>App: recordRefundAction(wallet, project, amount)
    App->>App: $transaction: WalletTransaction REFUND (-amount)<br/>Payment INBOUND_AR (targetType ENGINEER)

    KS->>App: createTransferAction(toUser, amount)
    App-->>App: WalletTransfer CQ-xxxx (PENDING)
    App-->>KS: Người nhận xác nhận acceptTransferAction
    App->>App: $transaction: TRANSFER_OUT (-amount) + TRANSFER_IN (+amount)<br/>cập nhật ví A, ví B
```

#### 5.5.2 Công thức & quy tắc

```text
Số dư ví kỹ sư = Σ ADVANCE + Σ TRANSFER_IN − Σ EXPENSE(đã duyệt) − Σ REFUND − Σ TRANSFER_OUT
```

| Quy tắc | Cách xử lý |
|---|---|
| Trần tạm ứng | `requestAdvanceAction` chặn nếu số tiền > `advanceLimit` (nếu hạn mức > 0) |
| Yêu cầu tạm ứng | Chỉ tạo khi `PENDING` → Giám đốc duyệt (APPROVED/REJECTED) → Kế toán giải ngân (DISBURSED) |
| Phiếu chi | Chỉ người duyệt (Giám đốc hoặc Kế toán) mới duyệt/từ chối; duyệt tạo `ProjectExpense` + trừ ví |
| Ví âm | Cho phép — thể hiện kỹ sư đã chi tiền túi |
| Hoàn ứng | Chỉ Kế toán/Giám đốc; không vượt số dư dương hiện tại |
| Chuyển quỹ | Người gửi phải đủ số dư; người nhận (hoặc Giám đốc/Kế toán) xác nhận mới trừ/cộng ví |
| Cảnh báo chứng từ | Phiếu chi `PENDING` quá 15 ngày hiển thị cảnh báo trên đầu trang `/wallet` |

### 5.6 Thư viện mục chi & Thư viện nội dung chi (gợi ý khi gõ)

```mermaid
flowchart TD
    subgraph LIB["Quản trị thư viện (/wallet)"]
        A1["Giám đốc/Kế toán: Thêm mục chi"] --> A2["CashCategory<br/>code CAT-xxx, parentId (tối đa 2 cấp),<br/>roleScope FIELD/ACCOUNTING, keywords, defaultLimit"]
        A3["Giám đốc/Kế toán: Ẩn/bật mục chi"] --> A4["isActive=false → ẩn khỏi Quick Chips<br/>(ẩn nhóm cha sẽ ẩn cả con)"]
        B1["Mọi vai trò nghiệp vụ: Thêm nội dung chi"] --> B2["ExpenseContentTemplate<br/>normalizedName unique = normalizeText(name)"]
        B3["Giám đốc/Kế toán: Ẩn/bật nội dung chi"] --> B4["isActive"]
    end

    subgraph CLAIM["Khai báo chi (kỹ sư)"]
        C1["Gõ vào ô Nội dung chi"] --> C2["normalizeText(input) (bỏ dấu, lowercase)"]
        C2 --> C3["Lọc template active:<br/>normalizedName.includes(q)<br/>hoặc keywords khớp chứa q"]
        C3 --> C4["Sort: bắt đầu bằng q → chứa trong tên → khớp từ khóa"]
        C4 --> C5["Hiện dropdown tối đa 8 gợi ý<br/>(tên + mục chi + số tiền mặc định)"]
        C5 --> C6["Click gợi ý → điền description,<br/>set categoryId, set defaultAmount"]
        C2 --> C7{"Chưa có trong thư viện?"}
        C7 -->|có| C8["Nút '+ Lưu nội dung này vào thư viện'"]
        C8 --> C9["createExpenseContentTemplateAction<br/>upsert theo normalizedName"]
        C9 --> C10["Cập nhật state suggestions ngay"]
    end
```

- Quick Chips hạng mục chi lấy từ `CashCategory` cấp con, `roleScope = FIELD`, `isActive = true`.
- Gợi ý hạng mục theo từ khóa: khi gõ `description`, so khớp `CashCategory.keywords`.
- Cảnh báo định mức: nếu `amount > category.defaultLimit` (khi defaultLimit > 0) hiển thị cảnh báo màu vàng; server vẫn cho gửi để Kế toán kiểm tra.
- Ngày chi mặc định = ngày hiện tại theo múi giờ trình duyệt (nếu để trống server tự lấy `new Date()`).
- **Chống duyệt/ghi trùng (đã gia cố):** mọi chuyển trạng thái `PENDING` dùng `updateMany({ where: { id, status: "PENDING" } })` và kiểm tra `count === 1` ngay trong `$transaction`; số dư ví cập nhật nguyên tử bằng `increment/decrement` (hoàn ứng/chuyển quỹ kèm điều kiện `balance >= amount`); `WalletTransaction` có ràng buộc unique `(refType, refId, type)` chống ghi sổ ví 2 lần cho cùng chứng từ.

### 5.7 DSR → Tiến độ WBS → Chi phí → P&L Real-time

```mermaid
flowchart TD
    A["DSR Form: dự án, ngày, thời tiết, WBS task, Zone,<br/>công tác, khối lượng, nhân công, OT, phụ cấp,<br/>chi phí hiện trường, vướng mắc"] --> B["createDailySiteReportAction<br/>DIRECTOR / PM_SITE"]
    B --> C["Zod validate + tìm Worker"]
    C --> D["calculateLaborDayCost():<br/>lương tháng/26 × workUnits + OT×1.5 + phụ cấp<br/>hoặc đơn giá công nhật"]
    D --> E["$transaction"]
    E --> F["nextDocNo('DSR') → DailySiteReport"]
    F --> G["DailyWorkLog (1 dòng công tác/phiếu)"]
    G --> H["Nếu có taskId: cộng completedQty,<br/>progressPct = min(100, ...), status DONE/IN_PROGRESS"]
    F --> I["LaborTimesheet (computedLaborCost)"]
    F --> J["Nếu expenseAmount > 0:<br/>nextDocNo('CP') → ProjectExpense (APPROVED)"]
    H --> K["revalidatePath('/', '/site-work', '/projects/[id]')"]
    I --> K
    J --> K

    subgraph FIN["buildProjectFinanceSummary(projectId) — erp-queries.ts"]
        Q1["contracts: Σ originalValue"] --> R1["contractRevenue =<br/>originalContractValue + Σ VO APPROVED sellDelta"]
        Q2["stockMovements POSTED:<br/>ISSUE totalCost − RETURN totalCost"] --> R2["materialNetCost"]
        Q3["laborTimesheets:<br/>INTERNAL_TECH / DAILY_CASUAL"] --> R3["internalLaborCost / casualLaborCost"]
        Q4["subcontractProgress: Σ certifiedAmount"] --> R4["subcontractCertifiedCost"]
        Q5["projectExpenses APPROVED/PAID:<br/>EQUIPMENT_RENTAL / còn lại"] --> R5["equipmentRentalExpense / siteOverheadExpense"]
        Q6["payments: INBOUND_AR / OUTBOUND_AP"] --> R6["cashInTotal / cashOutTotal / netCashflow"]
        Q7["projectBudgets: currentCapAmount"] --> R7["budgetVariances:<br/>utilization >100% OVER_BUDGET<br/>≥90% WARNING, else OK"]
    end

    R1 --> Z["computeProjectFinancialSummary()<br/>grossProfit = revenue − totalActualCost<br/>grossMarginPct"]
    R2 --> Z
    R3 --> Z
    R4 --> Z
    R5 --> Z
    R6 --> Z
    R7 --> Z
```

### 5.8 Hợp đồng → Milestone → Thu tiền IPC (đã chặn thu trùng & giữ bảo hành)

```mermaid
flowchart TD
    A["Tạo Hợp đồng (DIRECTOR/SALES)"] --> B["Tạo Contract + tự sinh 3 PaymentMilestone<br/>(30% ON_SIGN, 40% ON_PRESSURE_TEST, 25% ON_HANDOVER)"]
    B --> C["Nếu dự án chưa có ngân sách:<br/>tạo 6 ProjectBudget (MATERIAL, INTERNAL_LABOR,<br/>CASUAL_LABOR, SUBCONTRACT, EQUIPMENT_RENTAL, SITE_OVERHEAD)"]
    C --> D["Project.status = EXECUTING"]
    E["Bấm Thu tiền mốc"] --> F["collectMilestonePaymentAction<br/>DIRECTOR / ACCOUNTING"]
    F --> G{"milestone.status ∈ {PENDING, READY}<br/>và chưa có InvoiceIpc cho mốc<br/>và đúng dự án?"}
    G -->|không| H["Bỏ qua (no-op)"]
    G -->|có| I["retentionDeducted = round(amount × contract.retentionPct)<br/>netPayableAmount = amount − retention"]
    I --> J["$transaction: IPC-xxxx (status PAID,<br/>previousBilledAmount = Σ grossAmount trước đó)<br/>Payment PT-xxxx INBOUND_AR = net<br/>milestone.status = PAID"]
    J --> K["revalidatePath dự án + '/'"]
```

### 5.9 QA/QC MEPF (6 loại biểu mẫu)

```mermaid
flowchart LR
    A["QaqcFormCreator"] --> B["createQaqcFormAction<br/>DIRECTOR / PM_SITE / DESIGN"]
    B --> C{"formType"}
    C -->|SUBMITTAL / MIR / WIR / HANDOVER| D["Form cơ bản"]
    C -->|PRESSURE_TEST| E["Payload: testPressureBar, durationMinutes, result"]
    C -->|COMMISSIONING| F["Payload: measuredFlowM3h, controllerProgram, coverageCheck"]
    D --> G["nextDocNo(prefix: SUB/MIR/WIR/PT/COM/HO)"]
    E --> G
    F --> G
    G --> H["QaqcForm status:<br/>có người ký → APPROVED, không → SUBMITTED"]
```

### 5.10 Side Drawer liên kết, bộ lọc đã lưu & cộng tác (Giai đoạn 2B + 3)

```mermaid
flowchart TD
    A["Smart Grid: click 1 dòng dự án"] --> B["ProjectDrawer (client)<br/>SSR phần Tổng quan từ ProjectOverviewRow"]
    B --> C["useEffect → loadProjectDrawerAction(projectId)<br/>requireRole(ROLES)"]
    C --> D["getProjectDrawerData(projectId)<br/>Promise.all: BOQ allowance, tạm ứng, phiếu chi,<br/>DSR, VO, bình luận, phân công, audit log"]
    D --> E{"Tab đang xem?"}
    E -->|Tổng quan| F["Thông tin chung + GPS + tài chính rollup + cảnh báo ngân sách"]
    E -->|BOQ & vật tư| G["Bảng định mức / đã xuất / thu hồi / còn lại<br/>(vượt định mức tô đỏ)"]
    E -->|Thu chi & tạm ứng| H["Tổng đã tạm ứng / đã duyệt chi / chờ duyệt<br/>+ danh sách UT, CT"]
    E -->|Nhật ký & VO| I["DSR gần nhất + danh sách VO"]
    E -->|Bình luận| J["addProjectCommentAction / deleteProjectCommentAction<br/>→ AuditLog COMMENT_ADDED / COMMENT_DELETED"]
    E -->|Phân công| K["assignProjectMemberAction / removeProjectMemberAction<br/>(DIRECTOR, PM_SITE) → AuditLog PROJECT_MEMBER_*"]
    E -->|Lịch sử| L["AuditLog theo projectId hoặc entityType=PROJECT"]

    M["Toolbar Smart Grid: Lưu bộ lọc hiện tại"] --> N["saveProjectViewAction<br/>validate JSON config → SavedView (PROJECTS)<br/>unique (userId, module, name)"]
    N --> O["router.refresh() → getProjectSavedViews(userId)<br/>cá nhân + chia sẻ"]
    O --> P["Áp dụng bộ lọc → set globalFilter, cột lọc,<br/>grouping, sorting, columnVisibility"]
    Q["deleteProjectViewAction<br/>owner hoặc DIRECTOR"] --> O
```

### 5.11 Chấm công V3: nhiều công tác, nhiều thợ/ca & xuất Excel bảng công

```mermaid
flowchart TD
    A["DsrForm (PC) / MobileDsrForm (/m/ghi-nhat)"] --> B["Gom workLogs[] + workers[] (JSON)"]
    B --> C["createDailySiteReportAction<br/>DIRECTOR / PM_SITE"]
    C --> D["Zod: workLogInputSchema[] + workerLineSchema[]<br/>shift FULL_DAY | MORNING | AFTERNOON"]
    D --> E{"Ca sáng/chiều?"}
    E -->|có| F["workUnits = 0.5 công"]
    E -->|cả ngày| G["workUnits = 0.5 hoặc 1.0"]
    F --> H["calculateLaborDayCost từng dòng:<br/>lương tháng/26 × công + OT×1.5 + phụ cấp"]
    G --> H
    H --> I["$transaction: DSR (totalWorkers = unique thợ)<br/>+ DailyWorkLog[] + cộng WBS nhiều task<br/>+ LaborTimesheet[] (có shift) + ProjectExpense + AuditLog"]
    I --> J["Lịch sử DSR (hiển thị ca) + Bảng công V3 (TimesheetsGrid)"]
    J --> K["Form GET /api/timesheets/export?month=&projectId=<br/>→ getSession() → xlsx bảng công + dòng TỔNG CỘNG"]
```

- Nút **“Thêm cả tổ”** thêm tất cả nhân công đang hoạt động chưa có trong phiếu (chấm hộ tổ đội).
- Một thợ có thể có 2 dòng trong cùng ngày (ca sáng + ca chiều) — mỗi dòng là 1 `LaborTimesheet` riêng (0.5 công).
- `LaborTimesheet.shift`: `FULL_DAY | MORNING | AFTERNOON` (mặc định `FULL_DAY`).
- File Excel xuất qua Route Handler có kiểm tra đăng nhập, gồm các cột: Ngày, Mã DSR, Mã dự án, Dự án, Mã thợ, Họ tên, Loại thợ, Ca, Công, Tăng ca, Phụ cấp, Lương tính, Ghi chú, Người duyệt + dòng TỔNG CỘNG.

### 5.12 Mobile PWA `/m` & gợi ý dự án 4 tầng

```mermaid
flowchart TD
    A["Mở /m (PWA) trên điện thoại"] --> B{"getSession()?"}
    B -->|chưa| C["/login?next=/m → loginAction redirect về /m"]
    B -->|có| D["Mobile layout + PwaRegister (/sw.js)"]
    D --> E["/m: ví, chờ duyệt, dự án phân công"]
    D --> F["/m/du-an: gợi ý 4 tầng"]
    F --> F1["1. GPS Haversine: trong siteRadiusM hoặc gần nhất"]
    F --> F2["2. ProjectMember: dự án được phân công"]
    F --> F3["3. localStorage: 4 dự án xem gần đây"]
    F --> F4["4. Tìm kiếm không dấu (normalizeText)"]
    D --> G["/m/chi-phi: Quick Chips + autocomplete"]
    G --> H["POST /api/uploads/receipt (Route Handler ≤ 8MB)<br/>→ saveUpload(claims/...) + AuditLog"]
    H --> I["createExpenseClaimAction(receiptPath hợp lệ)"]
    D --> J["/m/ghi-nhat: DSR nhiều thợ/ca"]
    D --> K["/m/vi: ví, đề xuất tạm ứng"]
    I --> L["notifyTelegram (nếu có TELEGRAM_BOT_TOKEN/CHAT_ID)"]
    K --> L
```

- `manifest.ts`: `start_url: /m`, `display: standalone`, icon 192/512 (any + maskable), shortcuts tới Ghi nhật ký / Khai báo chi / Dự án.
- `public/sw.js`: network-first cho điều hướng `/m/*` (fallback cache khi mất mạng), cache-first cho `/_next/static`, `/icons`, manifest; bỏ qua `/api`, header `RSC: 1` và Server Actions để không phá dữ liệu động.
- Upload chứng từ mobile đi qua Route Handler `POST /api/uploads/receipt` (multipart, tối đa 8MB, chỉ jpg/png/webp/pdf), sau đó `createExpenseClaimAction` chỉ nhận `receiptPath` nếu đúng định dạng do hệ thống sinh và file tồn tại trên ổ đĩa.
- Telegram: `notifyTelegram()` gửi thông báo khi có đề xuất tạm ứng / phiếu chi mới hoặc được duyệt; tự bỏ qua an toàn nếu chưa cấu hình env. Webhook duyệt 1 chạm trong Telegram chưa triển khai (cần bot token + domain HTTPS công khai).

---

## 6. Bản đồ file — Server Actions

| File | Action | Vai trò được phép |
|---|---|---|
| `auth-actions.ts` | `loginAction` | Công khai |
| `auth-actions.ts` | `logoutAction` | Cần cookie |
| `actions.ts` | `createProjectAction` | DIRECTOR, SALES |
| `actions.ts` | `createDailySiteReportAction` | DIRECTOR, PM_SITE |
| `actions.ts` | `createStockMovementAction` | DIRECTOR, WAREHOUSE (override BOQ: chỉ DIRECTOR) |
| `actions.ts` | `createQaqcFormAction` | DIRECTOR, PM_SITE, DESIGN |
| `boq-actions.ts` | `importBoqExcelAction` | DIRECTOR, DESIGN, PM_SITE |
| `project-actions.ts` | `createZoneAction`, `createBoqLineAction` | DIRECTOR, DESIGN, PM_SITE |
| `project-actions.ts` | `createContractAction` | DIRECTOR, SALES |
| `project-actions.ts` | `createMilestoneAction` | DIRECTOR, SALES, ACCOUNTING |
| `project-actions.ts` | `collectMilestonePaymentAction` | DIRECTOR, ACCOUNTING |
| `project-actions.ts` | `createVariationOrderAction` | DIRECTOR, SALES, DESIGN, PM_SITE |
| `project-actions.ts` | `createProjectTaskAction` | DIRECTOR, DESIGN, PM_SITE |
| `project-actions.ts` | `createSubcontractOrderAction` | DIRECTOR, PM_SITE |
| `project-actions.ts` | `recordSubcontractProgressAction` | DIRECTOR, PM_SITE, ACCOUNTING |
| `workforce-actions.ts` | `createWorkerAction`, `toggleWorkerActiveAction`, `createSubcontractorAction` | DIRECTOR, PM_SITE |
| `workforce-actions.ts` | `createWorkItemCatalogAction` | DIRECTOR, DESIGN, PM_SITE |
| `workforce-actions.ts` | `createLaborSettlementAction` | DIRECTOR, ACCOUNTING |
| `workforce-actions.ts` | `createCustomerAction` | DIRECTOR, SALES |
| `workforce-actions.ts` | `createCatalogItemAction` | DIRECTOR, WAREHOUSE, DESIGN |
| `wallet-actions.ts` | `requestAdvanceAction`, `createExpenseClaimAction` | PM_SITE, DESIGN, SALES |
| `wallet-actions.ts` | `reviewAdvanceAction` | DIRECTOR |
| `wallet-actions.ts` | `disburseAdvanceAction` | ACCOUNTING |
| `wallet-actions.ts` | `reviewExpenseClaimAction`, `recordRefundAction` | DIRECTOR, ACCOUNTING |
| `wallet-actions.ts` | `createTransferAction` | PM_SITE, DESIGN, SALES, DIRECTOR |
| `wallet-actions.ts` | `acceptTransferAction`, `rejectTransferAction` | Người nhận / DIRECTOR / ACCOUNTING |
| `wallet-actions.ts` | `setWalletLimitAction`, `createCashCategoryAction`, `toggleCashCategoryAction`, `toggleExpenseContentTemplateAction` | DIRECTOR, ACCOUNTING |
| `wallet-actions.ts` | `createExpenseContentTemplateAction` | DIRECTOR, ACCOUNTING, PM_SITE, DESIGN, SALES |
| `collaboration-actions.ts` | `loadProjectDrawerAction` | Mọi vai trò đã đăng nhập |
| `collaboration-actions.ts` | `assignProjectMemberAction`, `removeProjectMemberAction` | DIRECTOR, PM_SITE |
| `collaboration-actions.ts` | `addProjectCommentAction`, `deleteProjectCommentAction` | Mọi vai trò (xóa: tác giả hoặc DIRECTOR) |
| `collaboration-actions.ts` | `saveProjectViewAction`, `deleteProjectViewAction` | Mọi vai trò (xóa: người tạo hoặc DIRECTOR) |
| `wallet-actions.ts` | `bulkReviewExpenseClaimsAction` | DIRECTOR, ACCOUNTING |
| `wallet-actions.ts` | `bulkReviewAdvancesAction` | DIRECTOR |
| `wallet-actions.ts` | `bulkDisburseAdvancesAction` | ACCOUNTING |
| `wallet-actions.ts` | `bulkAcceptTransfersAction`, `bulkRejectTransfersAction` | Người nhận / DIRECTOR / ACCOUNTING |

> Ngoài Server Actions còn có Route Handler: `POST /api/uploads/receipt` (upload chứng từ mobile ≤ 8MB, mọi vai trò đã đăng nhập) và `GET /api/timesheets/export` (xuất Excel bảng công tháng, mọi vai trò đã đăng nhập).

> Mỗi action đều kiểm tra `requireRole(...)`; dữ liệu vào được validate bằng Zod trước khi ghi DB. Các thao tác nhiều bảng chạy trong `prisma.$transaction` và sinh số chứng từ bằng `nextDocNo(tx, prefix)`.

---

## 7. Kiến trúc triển khai

```mermaid
flowchart TB
    subgraph Local["Local (dev)"]
        L1["npm run dev :3000"] --> L2[("prisma/dev.db")]
        L1 --> L3[("storage/uploads")]
    end
    subgraph VPS["VPS / Docker (khuyến nghị)"]
        N["Nginx/Caddy HTTPS"] --> A["Next.js :3000<br/>npm run build && npm run start"]
        A --> DB[("SQLite volume<br/>prisma/dev.db")]
        A --> UP[("Volume uploads<br/>/app/storage/uploads")]
    end
    subgraph Serverless["Serverless (Vercel...)"]
        S["Next.js Serverless"] --> PG[("PostgreSQL<br/>Neon/Supabase")]
        S --> S3[("Object Storage<br/>S3/R2")]
        NOTE["Cần đổi Prisma provider → postgresql<br/>+ thay storage.ts bằng SDK S3"]
    end
    Local -.->|backup file| VPS
    VPS -.->|khi cần scale / serverless| Serverless
```

Chi tiết triển khai & checklist bảo mật: [03-deployment.md](03-deployment.md).

---

## 8. Ghi chú trạng thái hiện tại

| Hạng mục | Trạng thái |
|---|---|
| Đăng nhập, RBAC theo vai trò, session cookie HMAC | ✅ |
| 34 tỉnh/TP + 3.321 xã/phường + alias tên cũ + GPS dự án | ✅ |
| Import BOQ Excel + đối soát định mức BOQ khi xuất kho + ghi đè của Giám đốc | ✅ |
| Kho: ISSUE / RETURN / GRN_PO / TRANSFER, chặn âm kho, UOM & Kit BOM | ✅ |
| Ví tạm ứng kỹ sư: tạm ứng → duyệt → giải ngân → khai báo chi → duyệt → hoàn ứng/chuyển quỹ | ✅ |
| Thư viện mục chi & thư viện nội dung chi + autocomplete không dấu | ✅ |
| P&L, dòng tiền, cảnh báo vượt trần ngân sách | ✅ |
| QA/QC 6 form, DSR, chấm công, giao khoán | ✅ (mức cơ bản) |
| Gia cố ví: chốt `PENDING` trong transaction, cập nhật số dư nguyên tử, unique chống ghi đúp `WalletTransaction` | ✅ |
| **Smart Grid Danh sách Dự án** (TanStack Table 8.21.3): tìm không dấu, lọc, sắp xếp, gom nhóm, ẩn/hiện cột, tổng rollup, xuất Excel, Side Drawer | ✅ |
| Side Drawer liên kết sâu: 7 tab (Tổng quan, BOQ & vật tư, Thu chi & tạm ứng, Nhật ký & VO, Bình luận, Phân công, Lịch sử) | ✅ |
| `ProjectMember` (tự phân công người tạo + thêm/gỡ/cập nhật vai trò), `Comment`, `SavedView` (cá nhân/chia sẻ) | ✅ |
| `AuditLog` phủ các luồng chính: dự án, DSR, kho, QA/QC, BOQ import, hợp đồng, thu mốc IPC, VO, ví tạm ứng, phân công, bình luận, bộ lọc | ✅ |
| Giai đoạn 4: Smart Grid Kho (tồn kho, đối soát BOQ, phiếu kho), Ví (tạm ứng, phiếu chi, chuyển quỹ, sổ cái ví, công nợ ví), Nhân công, QA/QC + chọn nhiều dòng + duyệt hàng loạt + xuất Excel | ✅ |
| Giai đoạn 5: Chấm công V3 nhiều công tác/nhiều thợ/ca sáng–chiều–cả ngày + chấm hộ cả tổ + Bảng công Smart Grid + xuất Excel bảng công tháng | ✅ |
| Giai đoạn 6: Mobile PWA `/m` (manifest, Service Worker, bottom nav), gợi ý dự án 4 tầng (GPS → phân công → gần đây → tìm không dấu), khai báo chi mobile có upload ảnh qua Route Handler, DSR mobile, ví mobile | ✅ |
| Thông báo Telegram khi có đề xuất/phiếu chi mới hoặc được duyệt (tùy chọn env) | ✅ (chưa gồm webhook duyệt 1 chạm) |
| Upload R2/S3 presigned URL, offline sâu IndexedDB, ảnh watermark GPS, webhook Telegram duyệt 1 chạm | ⏳ Kế hoạch |
| Purchase Order / Material Request / Nhập kho theo PO | ⏳ Schema có, chưa có UI |
| Bảo hành & ServiceTicket | ⏳ Schema có, chưa có UI |
| Upload R2/S3 presigned URL, backup script, security headers, rate-limit login, đổi provider Postgres | ✅ (R2 chưa test bằng tài khoản thật; Postgres chưa có server để chạy thử; xlsx chưa thay) |
| P1: Telegram Bot duyệt 1 chạm, phân quyền theo công trình (ProjectMember), offline nhẹ IndexedDB + idempotency key + watermark GPS, mua hàng MR/PO/nhập kho theo PO, bảo hành/ServiceTicket, xuất Excel P&L | ✅ |
| P1 hoàn tất thêm: SavedView mọi Smart Grid, duyệt DSR + ảnh hiện trường (watermark), khóa kỳ lương, nhập kho PO một phần + công nợ NCC/hóa đơn, Telegram nhiều người duyệt (TELEGRAM_USER_MAP) + lệnh /duyet /tuchoi /giaingan, chuyển toàn bộ Excel sang exceljs, artifacts go-live (health, deploy/, Dockerfile.prod, set-password) | ✅ |
| P1 còn nợ: Background Sync khi đóng hẳn app, giữ ảnh gốc, ETL SQLite→Postgres, test R2/Postgres thật, sổ công nợ NCC chưa sinh Payment dòng tiền | ⏳ |
| Hosting serverless | ⏳ Cần chuyển PostgreSQL + object storage |

---

## 9. Quyết định kiến trúc đã chốt & Lộ trình nâng cấp (V3 + ClickUp/Lark-style)

> Chốt ngày 27/12/2026. Coi bản **V3 là đặc tả nghiệp vụ/UX**; giữ nền **Next.js + TypeScript + Prisma**, không chuyển sang ASP.NET Core, không xây engine No-Code động kiểu Lark Base. Làm **"bảng liên kết + Side Drawer + Smart Grid"** trên schema cố định.

### 9.1 Stack chốt

| Tầng | Lựa chọn đã chốt | Ghi chú |
|---|---|---|
| Ngôn ngữ | **TypeScript (strict)** cho toàn bộ web PC, backend và mobile PWA | Dùng chung type + Zod giữa server/client |
| Web PC | Next.js 16 App Router (React 19) + Tailwind CSS 4 | Giữ nguyên codebase hiện tại, nâng cấp cuốn chiếu |
| UI nâng cao | shadcn/ui (Sheet/Dialog/Tabs) + Lucide Icons | Bổ sung khi làm Side Drawer/Modal; đã tương thích Tailwind 4 |
| Smart Grid | **TanStack Table 8.21.3** (đã cài) | Server-side pagination/lọc khi dữ liệu lớn; **không dùng AG Grid** giai đoạn này (có thể thay bằng v9 sau khi rà soát migration) |
| Validate / ORM | Zod 4 + Prisma 6 | Hiện SQLite local (`prisma/dev.db`); đích hosting là **PostgreSQL 16** |
| CSDL hosting | **PostgreSQL 16** (native trên VPS hoặc Neon/Supabase) | Lộ trình **2 bước**: (1) chuyển Postgres giữ `Float` → (2) migrate tiền sang `Decimal`/`BigInt` + audit lại arithmetic |
| Mobile | Cùng Next.js — PWA route `/m` + **Service Worker tự viết (`public/sw.js`)**, manifest `app/manifest.ts` | **Không dùng `next-pwa`** (ngừng cập nhật). Chưa dùng Serwist để giữ đơn giản; giai đoạn đầu không app native; cần app store mới bọc Capacitor hoặc React Native (Expo) |
| Upload / ảnh hiện trường | **Presigned URL → Cloudflare R2/S3** + **Route Handler `/api/...`** cho đồng bộ offline | **Không** đẩy ảnh/offline payload qua Server Action (body mặc định giới hạn 1MB, giữ toàn bộ file trong RAM) |
| Auth | **Giữ session cookie HMAC + scrypt hiện tại** | Không chuyển Auth.js v5; sau này cân nhắc `better-auth` nếu cần OAuth/2FA |
| Thông báo | **Telegram Bot** + thông báo trong app | iOS PWA push bị giới hạn → Telegram là kênh chính cho duyệt 1 chạm |
| Triển khai | VPS ≤4GB: Next.js `output: "standalone"` + PM2/systemd + Caddy/Nginx + PostgreSQL native + cron `pg_dump` → R2 | Docker vẫn giữ làm phương án phụ khi VPS ≥4GB hoặc cần deploy lặp lại đa môi trường |

### 9.2 Nguyên tắc kỹ thuật bắt buộc

1. **Không inline-edit tiền/kho trên bảng** — mọi thay đổi tài chính/kho đi qua form + Zod + transaction + ghi nhận người thao tác.
2. **Chốt trạng thái `PENDING` nguyên tử trong transaction** (`updateMany({ where: { id, status: "PENDING" } })` → `count === 1`), không đọc-rồi-ghi ngoài transaction; giảm số dư ví dùng `decrement` + điều kiện `balance >= amount` (hoàn ứng/chuyển quỹ).
3. **Chống ghi đúp**: `WalletTransaction` unique `(refType, refId, type)`; luồng đồng bộ offline sau này gửi kèm `Idempotency-Key` và chặn trùng ở DB.
4. **Tìm tiếng Việt không dấu** dùng `normalizeText` + cột chuẩn hóa (`normalizedName`, `keywordNormalized`); chỉ dùng `unaccent`/`pg_trgm` khi cần query trực tiếp trên DB.
5. **Tiền tệ**: khi lên PostgreSQL dùng `Decimal(18,2)` cho tiền, `Decimal(18,4)` cho khối lượng/đơn giá/hao hụt; tránh `Float`; không trả `BigInt` thô ra JSON (serialize string).
6. **Upload file lớn / nhiều ảnh từ mobile** đi qua presigned URL hoặc Route Handler, không qua Server Action.
7. **Duyệt tiền không kéo thả Kanban** — giữ nút duyệt 1 chạm; Kanban/Timeline chỉ dùng cho công việc/VO.

### 9.3 Lộ trình triển khai

| Giai đoạn | Hạng mục | Trạng thái |
|---|---|---|
| **1. Gia cố nền** | Chốt tài liệu kiến trúc; guard `PENDING` trong transaction + unique chống ghi đúp sổ ví | ✅ |
| **2A. Smart Grid Dự án** | TanStack Table 8.21.3: tìm không dấu, lọc trạng thái/phân loại/tỉnh, sắp xếp, gom nhóm + tổng nhóm, ẩn/hiện cột, xuất Excel, Side Drawer tóm tắt + GPS + cảnh báo ngân sách | ✅ |
| **2B. Side Drawer sâu** | 7 tab liên kết: Tổng quan/GPS/tài chính, BOQ vs thực xuất (tải khi mở drawer), Thu chi & tạm ứng, Nhật ký & VO, Bình luận, Phân công, Lịch sử | ✅ |
| **3. Nền tảng cộng tác** | `ProjectMember` (phân công kỹ sư theo dự án), `AuditLog` (ghi kèm transaction), `Comment`, `SavedView` (bộ lọc cá nhân/chia sẻ trong Smart Grid) | ✅ |
| **4. Smart Grid các module khác** | Generic `SmartGrid` (tìm không dấu, lọc, gom nhóm, ẩn/hiện cột, chọn nhiều dòng, bulk action, xuất Excel, Side Drawer): Kho (tồn kho, đối soát BOQ, phiếu kho), Ví (tạm ứng, phiếu chi, chuyển quỹ, sổ cái, công nợ ví + duyệt 1 chạm/hàng loạt), Nhân công, QA/QC | ✅ |
| **5. Chấm công V3** | DSR nhiều công tác + nhiều thợ/ca sáng–chiều–cả ngày, chấm hộ cả tổ, Bảng công Smart Grid, xuất Excel bảng công tháng qua Route Handler | ✅ |
| **6. Mobile PWA `/m`** | Manifest + Service Worker + bottom nav; gợi ý dự án 4 tầng (GPS Haversine → ProjectMember → xem gần đây → tìm không dấu); DSR mobile; khai báo chi mobile có Quick Chips/autocomplete/chụp ảnh qua Route Handler; ví mobile; thông báo Telegram tùy chọn | ✅ (webhook Telegram duyệt 1 chạm & offline sâu để sau) |
| **7. Hạ tầng dữ liệu** | Chuyển PostgreSQL (script `db:provider`, giữ Float) + backup (`npm run backup`, R2 tùy chọn); Cloudflare R2 + presigned URL (fallback local) + Route Handler idempotency; security headers, rate-limit login, `SESSION_SECRET` production guard; sau đó migrate tiền sang `Decimal`/`BigInt` + audit arithmetic | 🟡 Phần code ✅, chưa chạy Postgres/R2 thật |
| **9. P1 bổ sung** | Telegram Bot webhook duyệt 1 chạm; phân quyền theo công trình; offline nhẹ Dexie + watermark GPS; mua hàng MR/PO + nhập kho theo PO; bảo hành & ServiceTicket; xuất Excel P&L | ✅ (xem `docs/06-go-live-checklist.md`) |
| **8. Chặng 4 V3** | VO có trạng thái + ảnh, nhật ký ảnh watermark GPS + offline draft (Dexie), máy móc/QR, quyết toán thầu phụ | ⏳ (chờ chốt phạm vi) |

### 9.4 Sơ đồ luồng Smart Grid Danh sách Dự án (đã triển khai)

```mermaid
flowchart LR
    A["getDashboardOverview()<br/>ProjectOverviewRow + finance rollup + địa giới/GPS"] --> B["ProjectsSmartGrid (client)<br/>TanStack Table 8.21.3"]
    B --> C["Tìm không dấu<br/>normalizeText + khớp mọi từ khóa"]
    B --> D["Lọc cột equalsString<br/>Trạng thái / Phân loại / Tỉnh-TP"]
    B --> E["Gom nhóm status / segment /<br/>provinceName / customerName<br/>+ tổng HĐ, lãi gộp theo nhóm"]
    B --> F["Ẩn/hiện cột · Sắp xếp ·<br/>Tổng chân bảng theo tập đã lọc"]
    B --> G["Xuất Excel (xlsx)<br/>theo tập đã lọc + đã sắp xếp"]
    B --> H["Click dòng → Side Drawer<br/>Tổng quan + GPS + tài chính rollup + cảnh báo ngân sách"]
    H --> I["Mở hồ sơ đầy đủ /projects/[id]<br/>hoặc module Kho, Ví, Nhật ký"]
```

> Ghi chú: `getDashboardOverview` trả thêm `provinceName`, `communeName`, `addressDetail`, `lat/lng`, `startDate`, `targetEndDate`, `designEngineerName` cho Smart Grid (chỉ thêm trường, không phá vỡ trang Dashboard).
