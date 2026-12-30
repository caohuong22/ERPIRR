# 07. Tính năng nghiệp vụ nâng cấp (đợt 2)

Tài liệu tóm tắt các phân hệ được bổ sung cùng schema mới, quyền truy cập, quy trình nghiệp vụ và cách vận hành.

## 1. Kế toán tổng hợp & Báo cáo (`/reports`) — DIRECTOR / ACCOUNTING

Bổ sung các tab mới trong trang **Báo cáo & Công nợ**:

| Tab | Nội dung |
| --- | --- |
| Nhật ký chung & Số dư TK | Sinh bút toán Nợ/Có tự động từ phiếu thu/chi (`Payment`), chi phí dự án đã duyệt (`ProjectExpense`), hóa đơn NCC (`PurchaseInvoice`) và nghiệm thu IPC (`InvoiceIpc`) theo hệ tài khoản rút gọn TT200 (111, 112, 131, 1331, 141, 154, 331, 332, 334, 511). Có kiểm tra cân đối Nợ = Có, bảng số dư tài khoản và xuất Excel. |
| Báo cáo tài chính | Báo cáo kết quả kinh doanh luỹ kế (doanh thu theo IPC − chi phí thực tế dự án), P&L theo dự án và bảng cân đối kế toán rút gọn (tiền, phải thu, tồn kho, tài sản cố định, phải trả NCC, vốn chủ sở hữu). |
| Thuế GTGT | Thuế GTGT đầu ra ước tính từ giá trị IPC theo thuế suất BOQ đã duyệt (mặc định 8% nếu chưa có BOQ duyệt), thuế đầu vào theo hóa đơn NCC đã nhập VAT, tổng hợp theo dự án. |
| Đối chiếu ngân hàng | Danh sách phiếu thu/chi, đánh dấu đã đối chiếu kèm mã giao dịch ngân hàng (`Payment.bankRef`, `reconciledAt`, `reconciledBy`), bỏ đối chiếu, thống kê chờ đối chiếu, xuất Excel. |
| Ngân sách & Cam kết | Trần ngân sách so với thực chi + cam kết (PO chưa nhận hàng, giá trị giao khoán chưa nghiệm thu). |

- Trang dự án (`/projects/[id]`) cũng hiển thị cột **Đã cam kết (PO/GK)** và **Còn khả dụng** trong bảng đối soát ngân sách.
- Hóa đơn NCC có thêm trường **Thuế suất GTGT** (0/5/8/10%) và tự tách `vatAmount` từ tổng tiền hóa đơn; modal sửa hóa đơn cập nhật được thuế suất.
- Hủy phiếu thanh toán NCC: nút **Huỷ phiếu** trong lịch sử thanh toán của hóa đơn (chỉ DIRECTOR/ACCOUNTING) — hoàn công nợ về trạng thái trước đó, xóa dòng tiền `OUTBOUND_AP` tương ứng và ghi audit.

## 2. Bảng lương tháng đầy đủ (`/payroll`) — DIRECTOR / ACCOUNTING

- Tính lương từ chấm công đã duyệt (DSR APPROVED) + phụ cấp + tăng ca.
- **BHXH/BHYT/BHTN**: NLĐ 10,5% (8% + 1,5% + 1%), DN 21,5% (17,5% + 3% + 1%) trên lương đóng BHXH, trần 20 lần lương cơ sở (2.340.000đ × 20).
- **Thuế TNCN** theo biểu lũy tiến từng phần 7 bậc, giảm trừ bản thân 11.000.000đ + 4.400.000đ/người phụ thuộc.
- **Hợp đồng lao động**: số HĐ, loại HĐ (thử việc/xác định thời hạn/không xác định thời hạn/thời vụ), ngày bắt đầu/kết thúc, lương đóng BHXH, số người phụ thuộc — khai báo khi thêm/sửa nhân công tại `/workforce`.
- **Nghỉ phép**: tạo đơn, duyệt/từ chối; đơn đã duyệt được trừ/cộng ngày nghỉ vào bảng lương kỳ.
- **Chốt bảng lương kỳ**: lưu `PayrollRecord` (gross, bảo hiểm NLĐ/DN, thu nhập chịu thuế, thuế TNCN, thực lĩnh, ngày nghỉ) theo kỳ.
- Cột **Đã chi trả / Còn lại tạm tính** đối chiếu phiếu tạm ứng/chi lương trong kỳ; xuất Excel đầy đủ các cột mới.
- Sửa từng dòng chấm công tại `/site-work` (modal “Sửa”) — tính lại lương theo đơn giá nhân công, chặn khi kỳ lương đã khóa hoặc đã quyết toán.

## 3. Tài sản cố định & Khấu hao (`/assets`) — DIRECTOR / ACCOUNTING

- Danh mục tài sản cố định (máy móc, phương tiện, dụng cụ, thiết bị IT, khác): mã tự sinh `TS-...`, serial, ngày mua, nguyên giá, giá trị thu hồi, thời gian khấu hao (tháng), dự án, vị trí.
- **Trích khấu hao tháng** đường thẳng: ghi `AssetDepreciation` theo kỳ; tài sản gắn dự án tự tạo `ProjectExpense` hạng mục `EQUIPMENT_RENTAL` vào P&L dự án (chống ghi trùng kỳ); tài sản công ty không gắn dự án vẫn lưu khấu hao.
- Thanh lý tài sản, xóa tài sản chưa phát sinh khấu hao; thống kê nguyên giá, khấu hao luỹ kế, giá trị còn lại, khấu hao bình quân/tháng.

## 4. CRM & Báo giá (`/crm`) — DIRECTOR / SALES

- Pipeline cơ hội theo 7 giai đoạn (Mới → Đã liên hệ → Khảo sát → Đã báo giá → Thương lượng → Thắng/Thua), giá trị dự kiến, xác suất, tổng pipeline có trọng số, liên kết khách hàng.
- Quản lý báo giá (`BG-...`): gắn cơ hội/khách hàng/dự án, giá trị, trạng thái (Nháp/Đã gửi/Thắng/Thua/Hết hiệu lực), hiệu lực đến; cập nhật trạng thái tự đồng bộ giai đoạn cơ hội khi Thắng/Thua.

## 5. RFQ — So sánh báo giá nhà cung cấp (`/rfq`) — DIRECTOR / PM_SITE / WAREHOUSE / ACCOUNTING

- Tạo RFQ (`RFQ-...`) theo dự án, thêm nhiều dòng vật tư, nhập báo giá nhiều NCC (tổng tiền, thời gian giao, ghi chú).
- Bảng so sánh tự sắp xếp giá thấp nhất, đánh dấu **RẺ NHẤT** / **ĐÃ CHỌN**; Giám đốc chọn NCC (award) → RFQ chuyển `AWARDED` và gửi thông báo cho Thủ kho/Kế toán để lập PO.
- Chốt nhận giá / mở lại / huỷ / xoá RFQ, xoá báo giá (khi chưa chọn NCC).

## 6. Kho vận nâng cao (`/warehouse`)

- **Min/Max tồn kho**: cấu hình khi sửa vật tư; cảnh báo dưới min/vượt max trên tab **Giữ chỗ & Cảnh báo**, banner cảnh báo đầu trang và tự gửi thông báo in-app cho Giám đốc/Thủ kho khi xuất kho làm tồn dưới min (chống trùng theo ngày).
- **Giữ chỗ tồn kho** (`StockReservation`, mã `RSV-...`): kiểm tra tồn khả dụng (onHand − reserved), cộng `reservedBaseQty`, giải phóng khi không cần; hiển thị lịch sử giữ chỗ.
- **Lô & Serial**: phiếu kho nhập thêm `lotNo` và danh sách serial (vật tư có `trackSerial`); hiển thị trong chi tiết phiếu kho.
- **Mã vạch Code39**: trang in `/print/barcode/[itemId]` (SKU, tên, ĐVT, giá, mã vạch Code39 scannable) — nút **Mã vạch** tại danh mục vật tư.

## 7. Thông báo in-app & Nhắc bảo trì

- Bảng `Notification` theo người dùng hoặc vai trò; chuông thông báo trên header (desktop & mobile) hiển thị số chưa đọc, trang `/notifications` xem/đánh dấu đã đọc/tất cả đã đọc.
- Sự kiện tự động: DSR chờ duyệt, BOQ trình duyệt/duyệt, hóa đơn NCC mới, đơn nghỉ phép mới, RFQ chọn NCC, tồn dưới min, nhắc bảo trì.
- **Nhắc bảo trì 30 ngày**: nút “Quét nhắc bảo trì (30 ngày)” tại `/warranty` hoặc cron gọi `GET/POST /api/cron/maintenance-reminders` với header `Authorization: Bearer <CRON_SECRET>` (hoặc phiên DIRECTOR/PM_SITE/OM_TECH). Chống trùng theo `(warrantyRecordId, ngày đến hạn)`.
- Cấu hình `.env`: `CRON_SECRET="..."`.

## 8. In / Xuất PDF biểu mẫu

Các trang in chuẩn (nút In / Lưu PDF của trình duyệt, tự ẩn menu khi in):
- `/print/qaqc/[id]` — Biên bản nghiệm thu MEPF (Submittal/MIR/WIR/Thử áp/Commissioning/Bàn giao).
- `/print/dsr/[id]` — Nhật ký thi công ngày (công tác, chấm công, chi phí, chữ ký).
- `/print/advance/[id]` — Giấy đề nghị tạm ứng kỹ sư.
- `/print/claim/[id]` — Phiếu đề nghị thanh toán chi phí/hoàn ứng.
- `/print/barcode/[itemId]` — Tem mã vạch Code39 vật tư.

## 9. Hủy giao dịch ví (`WalletTransaction`)

- Bổ sung `voidedAt`, `voidedBy`; nút **Huỷ GD** trong sổ cái giao dịch ví (DIRECTOR/ACCOUNTING). Hệ thống tạo bút toán đảo (`ADJUSTMENT`, `refType = VOID`) và cập nhật lại số dư ví, chặn nếu số dư không đủ hoặc giao dịch đã huỷ.

## 10. Nghiệp vụ khác đã hoàn thiện ở đợt trước (tiếp tục áp dụng)

- DSR chỉ vào P&L/tiến độ khi APPROVED; có từ chối kèm lý do và **Hoàn tác duyệt (reopen)** cho Giám đốc (trừ lại WBS, về DRAFT/APPROVED => SUBMITTED).
- BOQ phải APPROVED mới có hiệu lực kiểm soát định mức; khóa sửa/xoá dòng BOQ đã duyệt/chờ duyệt; quy trình Trình duyệt → Duyệt & khóa / Từ chối.
- Giá vốn xuất/hoàn kho bình quân gia quyền theo phiếu nhập mua `GRN_PO`; thanh toán NCC tạo dòng tiền `OUTBOUND_AP`, hỗ trợ trả một phần.
- Phân quyền đọc theo dự án được phân công; ví chỉ DIRECTOR/ACCOUNTING xem toàn bộ; file chứng từ/DSR giới hạn theo dự án; xuất Excel bảng công lọc quyền & chỉ tính DSR đã duyệt.
- Cap nghiệm thu thầu phụ theo hợp đồng, retention theo hợp đồng dự án; chặn tổng mốc thanh toán > 100%, cap tổng giá trị mốc; huỷ thu mốc IPC và huỷ đợt nghiệm thu thầu phụ.
- Bảo hành resolve sinh doanh thu `INBOUND_AR` & chi phí `ProjectExpense`, tự dời `nextPmDate`; QA/QC nhập kết quả ĐẠT/KHÔNG ĐẠT & độ phủ.
- Validate chéo dự án cho Zone/Task/WorkItem/MR/PO/hợp đồng/mốc/VO; hoàn ứng chặn vượt tạm ứng đã giải ngân theo dự án; hạn mức tạm ứng theo dư nợ luỹ kế.

## 11. Kiểm thử & vận hành

- `npx tsc --noEmit` pass; `npm test` **110 test pass** (15 file, gồm test mới cho tính lương/thuế TNCN, sinh bút toán kế toán, DSR, BOQ, cap thầu phụ...); `npm run build` pass.
- Schema đã được áp dụng an toàn vào `prisma/dev.db` bằng `prisma db push` (chỉ thêm bảng/cột mới, giữ nguyên dữ liệu).
- Migration PostgreSQL: dùng `npm run db:provider -- postgres` (script đã có sẵn) — lưu ý vẫn dùng `Float` ở bước chuyển đầu, chuyển `Decimal` là bước riêng sau khi kiểm thử.

## 12. Giới hạn còn lại (cần đợt kỹ thuật riêng)

- Chuyển toàn bộ tiền tệ từ `Float` sang `Decimal`/`BigInt` + migration dữ liệu thật sang PostgreSQL (script chuyển provider có sẵn nhưng chưa migrate dữ liệu thật).
- Email/thông báo đẩy ngoài hệ thống (Telegram đã có lib, cần cấu hình bot thật); R2 cần credentials thật để kiểm thử end-to-end.
- Báo cáo thuế chính thức (tờ khai 01/GTGT, quyết toán TNCN) và báo cáo tài chính pháp định theo mẫu Bộ Tài chính; kế toán hiện là báo cáo quản trị rút gọn.
- E2E trình duyệt tự động (Playwright) và kiểm thử tải.
