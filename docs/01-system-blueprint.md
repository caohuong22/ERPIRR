# Bản Thiết Kế Tổng Thể — ERP Ngành Tưới Tự Động (ERPIRR)

> **Định vị hệ thống:** Hệ thống ERP chuyên biệt cho doanh nghiệp **Thi công trọn gói & Cung cấp giải pháp Tưới tự động** (bao gồm cả **Tưới Cảnh quan** và **Tưới Nông nghiệp**), xây dựng trên khung quản trị chuẩn **MEPF (Cơ điện - Cấp thoát nước - PCCC)** kết hợp các đặc thù kỹ thuật thủy lực và vật tư ngành tưới.

---

## 1. Đối chiếu Khung chuẩn MEPF & Đặc thù Ngành Tưới Tự Động

Ngành Tưới tự động có chuỗi giá trị tương đồng đến **80%** với nhà thầu MEPF (từ lúc tiếp nhận mặt bằng, lập dự toán BOQ, trình duyệt vật tư, thi công ngầm/lắp đặt thiết bị, thử áp, nghiệm thu theo giai đoạn đến bảo hành). **20% khác biệt cốt lõi** tạo nên giá trị riêng của ERPIRR nằm ở 6 điểm sau:

| Khía cạnh | Chuẩn MEPF thông thường | Đặc thù Ngành Tưới Tự Động (Cảnh quan & Nông nghiệp) | Thiết kế đáp ứng trong ERPIRR |
| :--- | :--- | :--- | :--- |
| **Đơn vị thiết kế & Bóc tách** | Chia theo Tầng / Khu vực / Hệ thống (HVAC, Điện, Nước, PCCC) | Chia theo **Zone / Ca tưới** (Cảnh quan) hoặc **Lô / Thửa / Ha** (Nông nghiệp), gắn thông số **Lưu lượng ($m^3/h$), Cột áp ($bar$), Loại đầu tưới / Loại cây** | Module Kỹ thuật quản lý **Cây Zone/Block** ngay trên dự án, liên kết trực tiếp với từng dòng BOQ |
| **Cấu trúc Vật tư (BOM / Kit)** | Chủ yếu vật tư đơn lẻ hoặc tủ điện lắp ráp | **Cụm lắp ráp (Assembly Kit)** rất phổ biến: 1 Bộ đầu tưới = Thân Pop-up + Béc phun + Khớp nối mềm (Swing Joint) + Đai khởi thủy | Hỗ trợ **Mã Kit/Combo** trên BOQ báo giá (1 dòng gọn cho khách), khi xuất kho tự rã thành từng SKU linh kiện thực tế |
| **Đơn vị tính (Dual UOM)** | Cái, Bộ, Mét, Cây | Ống HDPE/LDPE/Dây nhỏ giọt nhập theo **Cuộn (100m - 500m)** nhưng xuất/báo giá theo **Mét**; thường xuyên **xuất nguyên cuộn, thi công xong trả lại cuộn dở** | Cơ chế **Quy đổi đơn vị (Cuộn ↔ Mét, Cây ↔ Mét)** + quy trình **Xuất kho - Thu hồi hoàn trả thừa (Material Return)** |
| **Thay đổi hiện trường (VO)** | Phát sinh theo điều chỉnh kiến trúc | Rất hay phát sinh ngoài hiện trường: đổi chủng loại cây, chủ nhà đổi bố cục sân vườn, thay hãng vật tư tương đương (Rain Bird ↔ Hunter ↔ Netafim) | Hỗ trợ **BOQ Versioning**, **Phiếu phát sinh (VO)** và danh mục **Vật tư thay thế tương đương (Substitute SKU)** |
| **Kiểm định & Bàn giao (QA/QC)** | Thử áp đường ống, đo cách điện, nghiệm thu khuất | **Thử áp ống chính/nhánh trước khi lấp đất**, **Chạy thử từng Zone & Căn chỉnh góc/bán kính phun**, bàn giao **Lịch tưới (Controller Schedule)** và hướng dẫn hệ thống lọc/châm phân | Bộ **Form QA/QC chuyên biệt** (MIR, WIR, Thử áp, Commissioning Zone, Bàn giao Lịch tưới) |
| **Hậu mãi & Vận hành (O&M)** | Bảo hành thiết bị 12-24 tháng | Cần bảo trì theo **mùa vụ**: vệ sinh lọc đĩa/cát, chỉnh béc bị cỏ che/lệch góc, kiểm tra van điện từ, thay pin cảm biến, bảo dưỡng trạm bơm | Module **Bảo hành & Lịch bảo trì định kỳ** kích hoạt tự động sau nghiệm thu bàn giao |

---

## 2. Kiến trúc 10 Module Cốt Lõi

Hệ thống được tổ chức thành 3 tầng nghiệp vụ xuyên suốt:

```mermaid
flowchart TD
    subgraph T1["Tầng 1: Kinh doanh, Kỹ thuật & Chuẩn bị Dự án"]
        M1["M1. CRM & Khảo sát"]
        M2["M2. Kỹ thuật Thủy lực & BOQ"]
        M3["M3. Hợp đồng & Ngân sách"]
    end

    subgraph T2["Tầng 2: Chuỗi cung ứng & Thi công Hiện trường"]
        M4["M4. Danh mục Vật tư & Kit/UOM"]
        M5["M5. Mua sắm (PR / RFQ / PO)"]
        M6["M6. Kho Tổng & Kho Công trình"]
        M7["M7. Tiến độ & QA/QC (Form MEPF)"]
        M8["M8. Thầu phụ & Đội thi công"]
    end

    subgraph T3["Tầng 3: Tài chính Dự án & Hậu mãi"]
        M9["M9. Công nợ, IPC & Lãi/Lỗ (P&L)"]
        M10["M10. Bảo hành & Bảo trì (O&M)"]
    end

    M1 --> M2 --> M3
    M2 --> M5
    M4 --> M2
    M4 --> M5 --> M6
    M3 --> M7
    M6 --> M7
    M8 --> M7
    M3 --> M9
    M6 --> M9
    M7 --> M9
    M7 --> M10
```

### Chi tiết chức năng từng Module

#### M1. CRM, Quản lý Cơ hội & Khảo sát Hiện trường (`CRM & Survey`)
- Quản lý đa đối tượng khách hàng: **Chủ đầu tư cá nhân (Biệt thự)**, **Tổng thầu Xây dựng / Cảnh quan**, **Chủ trang trại / Doanh nghiệp nông nghiệp**, **Đại lý**.
- **Phiếu khảo sát chuẩn (Site Survey Form)** chia theo 2 template:
  - *Cảnh quan:* Tổng diện tích mảng xanh, bản vẽ kiến trúc/cảnh quan, vị trí đặt tủ điều khiển & bể nước, nguồn điện (1 pha/3 pha), áp lực nước cấp, yêu cầu thẩm mỹ (âm đất, chống phá hoại).
  - *Nông nghiệp:* Diện tích (ha), địa hình độ dốc, nguồn nước (giếng khoan, ao hồ, kênh), chất lượng nước (cần lọc cát/đĩa/ly tâm), loại cây & khoảng cách hàng x cây, nhu cầu châm phân tự động.
- Quản lý Pipeline cơ hội từ lúc tiếp nhận đến khi chốt hoặc hủy (kèm lý do trượt thầu).

#### M2. Kỹ thuật, Thiết kế Zone & Dự toán BOQ (`Engineering & BOQ`)
- **Cấu trúc Zone / Block tưới:** Cho phép khai báo danh sách các Zone/Lô ngay trong dự án (VD: `Zone 01 - Thảm cỏ trước (Spray, 2.4 m3/h)`, `Lô A1 - Sầu riêng 2ha (Béc bù áp, 18 m3/h)`).
- **Lập BOQ chuẩn cây phân cấp WBS của MEPF:**
  1. Hệ thống Trạm bơm & Lọc trung tâm
  2. Hệ thống Châm phân / Định lượng *(nếu là Nông nghiệp)*
  3. Đường ống trục chính & Van khóa
  4. Hệ thống các Zone tưới (Van điện từ, Ống nhánh, Đầu tưới / Dây nhỏ giọt, Phụ kiện)
  5. Hệ thống Điều khiển, Dây tín hiệu/Decoder & Cảm biến
  6. Vật tư phụ & Nhân công lắp đặt, Vận chuyển, Chạy thử
- **Import / Export Excel BOQ:** Hỗ trợ import nhanh bảng khối lượng xuất từ AutoCAD / tool bóc tách để không phải nhập tay từng dòng.
- **Bóc tách vật tư ròng (Material Take-off):** Tự động rã các dòng Kit/Combo thành SKU chuẩn, cộng % hao hụt (wastage) theo loại vật tư (VD: ống PVC +5%, phụ kiện +3%), tính ra **Giá vốn dự toán** và **Biên lợi nhuận gộp dự kiến**.
- **Quản lý phiên bản BOQ (v1, v2, Final):** So sánh chênh lệch giữa các lần điều chỉnh báo giá.

#### M3. Hợp đồng, Phát sinh & Ngân sách Dự án (`Contracts & Budgeting`)
- Tạo Hợp đồng từ BOQ đã chốt, tự động khóa **Ngân sách chuẩn (Baseline Budget)** cho dự án:
  - Trần ngân sách Vật tư (Material Cap)
  - Trần ngân sách Nhân công / Thầu phụ (Labor Cap)
  - Chi phí triển khai, máy đào, ăn ở đi lại (Direct Overhead)
- **Quản lý Phụ lục phát sinh (Variation Order - VO):** Mọi thay đổi ngoài hợp đồng phải lập phiếu VO (Tăng/Giảm khối lượng hoặc Đổi thiết bị), được khách hàng duyệt trước khi cập nhật lại BOQ thi công & Ngân sách.
- **Kế hoạch Đợt thanh toán (Payment Milestones):** Cấu hình linh hoạt theo từng hợp đồng (Tạm ứng, Giao hàng, Nghiệm thu phần ngầm, Bàn giao chạy thử, Giữ lại bảo hành 5%).

#### M4. Danh mục Vật tư Chuẩn hóa (`Master Catalog, Kit & UOM`)
- Phân nhóm chuẩn ngành tưới: *Máy bơm & Biến tần*, *Bộ lọc*, *Van điện từ & Van cơ*, *Bộ điều khiển & Cảm biến*, *Đầu tưới cảnh quan (Spray/Rotor)*, *Tưới nhỏ giọt & Béc nông nghiệp*, *Ống uPVC/HDPE/LDPE*, *Phụ kiện nối*, *Thiết bị châm phân*, *Vật tư điện & Phụ kiện thi công*.
- Thuộc tính kỹ thuật tìm kiếm nhanh: Hãng (Rain Bird, Hunter, Toro, Netafim, Azud, Tiền Phong...), Cỡ ren / Đường kính ($\Phi$), Lưu lượng, Áp suất PN, Mã hãng (Part Number).
- **Định nghĩa Kit/Combo** & **Quy đổi UOM** (1 Cuộn = 200m, 1 Cây = 4m, 1 Hộp = 50 cái).
- **Danh sách Vật tư thay thế tương đương** để kỹ thuật/mua hàng xử lý nhanh khi thiếu tồn kho.

#### M5. Mua sắm & Chuỗi cung ứng (`Procurement`)
- **Đề nghị mua hàng (PR):** Tạo trực tiếp từ BOQ dự án sau khi đối trừ tồn kho khả dụng (Net Requirement), gộp nhiều dự án hoặc mua riêng cho 1 dự án.
- **So sánh giá Nhà cung cấp (RFQ) & Đơn đặt hàng (PO):** Theo dõi trạng thái đặt cọc, lịch hàng về (ETA), chứng từ CO/CQ (rất cần khi trình duyệt vật tư cho dự án cảnh quan lớn / resort).

#### M6. Quản lý Kho & Đối soát Vật tư Công trình (`Inventory & Site Logistics`)
- Tách bạch **Kho Tổng** (hàng tự do), **Hàng giữ chỗ cho Dự án (Reserved)** và **Kho Công trình (Site Stock)**.
- **Kiểm soát xuất vật tư theo định mức BOQ:** Khi chỉ huy trưởng yêu cầu xuất kho (Material Issue), hệ thống hiển thị *Đã xuất / Định mức BOQ*. Nếu vượt định mức (vượt trần), yêu cầu duyệt ngoại lệ hoặc gắn với VO phát sinh.
- **Nghiệp vụ Thu hồi & Điều chuyển (Material Return / Transfer):** Thu hồi ống cuộn thừa, phụ kiện dư sau khi hoàn thành công trình về kho tổng hoặc chuyển thẳng sang công trình khác — **trừ ngược lại chi phí vật tư vào P&L dự án cũ**.
- **Theo dõi Serial / Bảo hành:** Bắt buộc nhập Serial cho Máy bơm, Tủ điều khiển, Biến tần khi xuất kho để truy xuất bảo hành.

#### M7. Quản lý Thi công, Công tác Hàng ngày & QA/QC MEPF (`Execution, Daily Work & QA/QC`)
- **Lập tiến độ thi công (WBS Milestones)** chuẩn 6 giai đoạn ngành tưới:
  1. Tập kết vật tư & Định vị tuyến ống/đầu tưới
  2. Đào rãnh, lắp đặt ống trục chính & trạm bơm/lọc
  3. Lắp ống nhánh, hộp van điện từ & đi dây tín hiệu
  4. **Thử áp đường ống & Nghiệm thu phần ngầm (Trước khi lấp đất)**
  5. Lắp đầu tưới/dây nhỏ giọt, đấu nối tủ điều khiển
  6. **Chạy thử (Commissioning), Căn chỉnh góc/lưu lượng & Bàn giao**
- **Quản lý Công tác Thi công Hàng ngày (Daily Site Report - DSR):**
  - **Kế hoạch & Giao việc trong ngày/tuần:** Chỉ huy trưởng giao đầu việc cụ thể theo Zone/Hạng mục (VD: *Đào rãnh trục chính Zone 1*, *Rải ống HDPE Φ63*, *Lắp 40 béc Rotor*) kèm định mức mục tiêu ngày.
  - **Báo cáo khối lượng công tác trong ngày:** Tổ trưởng/Kỹ sư nhập sản lượng thực tế hoàn thành (`+120 m` ống, `+25 đầu tưới`, `+2 cụm van`), trạng thái (`Đang làm` / `Hoàn thành` / `Vướng mặt bằng`), đính kèm ảnh chụp hiện trường trước-sau → **tự động cộng dồn % tiến độ WBS** và khối lượng giao khoán.
  - **Theo dõi Thời tiết, Ca máy & Vướng mắc (Blockers):** Ghi nhận mưa/nắng theo buổi (căn cứ xin gia hạn tiến độ với CĐT), ca máy đào mini/máy hàn nhiệt, vật tư tiêu hao tại chỗ và chờ mặt bằng tổng thầu.
- **Bộ Form mẫu MEPF chuẩn hóa cho Tưới** (Xem chi tiết ở Mục 4).

#### M8. Quản lý Nhân công, Chấm công & Đội Thầu phụ (`Workforce & Subcontractors`)
Hỗ trợ đầy đủ cả **3 nhóm lao động thực tế** trên công trình tưới tự động:
1. **Nhân công & Kỹ thuật Nội bộ:**
   - **Chấm công theo Dự án (Project Timesheet):** Chấm công hàng ngày (`1.0 công`, `0.5 công`, `Tăng ca OT`) gắn thẳng với `Project ID` và `Công tác thực hiện` → cuối tháng tự động **phân bổ chi phí lương + bảo hiểm vào đúng P&L từng dự án** (VD: 18 công dự án A, 8 công dự án B).
   - **Phụ cấp hiện trường & Tạm ứng:** Quản lý công tác phí đi tỉnh, tiền ăn/ở công trình, xăng xe và tạm ứng lương cho thợ đi công trình xa.
2. **Thợ thời vụ / Công nhật địa phương:**
   - Điểm danh nhanh theo ngày tại công trình (đào rãnh, lấp đất), tính tiền công nhật (`Số công × Đơn giá ngày + OT`), quản lý chi trả theo tuần qua Tổ trưởng/Chỉ huy trưởng.
3. **Đội Thi công / Thầu phụ Giao khoán:**
   - Giao khoán theo đơn giá m ống đào/lắp, theo điểm đầu tưới, theo cụm van/trạm bơm hoặc trọn gói theo ha/Zone.
   - Tự động tổng hợp sản lượng từ **Báo cáo công tác hàng ngày** để đối chiếu nghiệm thu & thanh toán từng đợt (giảm gian lận/nhầm khối lượng).

#### M9. Tài chính Dự án, Kiểm soát Chi phí, Dòng tiền & P&L Real-time (`Project Finance & Cost Control`)
Kết nối trực tiếp dữ liệu từ **Hiện trường (M7, M8)** và **Kho/Mua hàng (M5, M6)** sang kế toán dự án theo 4 trụ cột:
- **Kiểm soát Ngân sách & Chi phí theo Hạng mục (Cost Control):** So sánh 3 cột theo thời gian thực cho từng nhóm chi phí (*Vật tư*, *Nhân công nội bộ & thời vụ*, *Đội khoán/Thầu phụ*, *Ca máy & Chi phí hiện trường*): **Ngân sách BOQ (+VO)** vs. **Đã cam kết (PO/HĐ khoán)** vs. **Chi phí thực tế phát sinh** → cảnh báo đỏ ngay khi một nhóm vượt ngưỡng (VD: > 90% ngân sách).
- **Liên thông Chi phí Hiện trường & Lương Công trình:**
  - *Từ Chấm công (`M8`):* Tiền công nhật, tăng ca OT, phụ cấp đi tỉnh/ăn ở và phần lương nội bộ phân bổ theo số công dự án tự động hạch toán thành **Chi phí nhân công dự án** và tạo **Đề nghị chi/Bảng thanh toán (`AP`)** sau khi trừ tạm ứng.
  - *Từ Công tác ngày (`DSR - M7`):* Ca máy thuê ngoài (máy đào, máy hàn, xe cẩu) và chi phí phát sinh tại công trình (xăng dầu, mua vặt) gắn bill chụp ảnh để kế toán duyệt chi vào đúng dự án.
  - *Từ Khối lượng hoàn thành (`daily_work_logs` + `QA/QC`):* Khối lượng nghiệm thu đội khoán đẩy sang **AP Thầu phụ**; khối lượng nghiệm thu với Chủ đầu tư đẩy sang **Đề nghị thanh toán giai đoạn (`IPC` - AR)**.
- **Quản lý Công nợ (AR/AP) & Tiền giữ lại bảo hành (`Retention`):** Theo dõi phải thu khách hàng (kể cả khoản 5% bảo hành chờ hết 12 tháng) và phải trả NCC, đội khoán, công nhật.
- **Theo dõi Song song P&L và Dòng tiền Dự án (Cashflow):**
  - **P&L Dự án:** Biết dự án đang **Lãi hay Lỗ** trên doanh thu hợp đồng và chi phí thực tế (đã trừ vật tư thu hồi).
  - **Dòng tiền Dự án (Tiền Vào vs. Tiền Ra):** Biết tại thời điểm hiện tại dự án đang **Dương tiền** hay **Âm dòng tiền** (đã thu khách hàng bao nhiêu vs. đã thực chi cho vật tư, nhân công, máy móc bao nhiêu).

#### M10. Bảo hành & Dịch vụ Bảo trì O&M (`Warranty & Maintenance`)
- Tự động sinh **Hồ sơ bảo hành (Warranty Record)** ngay khi ký Biên bản bàn giao (Handover).
- Quản lý **Ticket sự cố (Service Ticket):** Tiếp nhận báo lỗi (rò rỉ ống, kẹt van, mất tín hiệu decoder, bơm không lên áp), phân công kỹ thuật, xuất vật tư thay thế (tính phí hoặc miễn phí theo diện bảo hành).
- **Lịch bảo trì định kỳ (Preventive Maintenance):** Tự động nhắc lịch kiểm tra hàng tháng/quý cho các hợp đồng bảo dưỡng cảnh quan hoặc trang trại.

---

## 3. Luồng Nghiệp vụ Xuyên suốt (End-to-End Lifecycle)

```mermaid
flowchart LR
    S1["1. Khảo sát hiện trường"] --> S2["2. Thiết kế Zone & BOQ"]
    S2 --> S3{"Chốt Báo giá?"}
    S3 -->|Điều chỉnh| S2
    S3 -->|Ký HĐ| S4["3. Hợp đồng & Ngân sách"]
    S4 --> S5["4. Duyệt mẫu & Mua hàng (PO)"]
    S5 --> S6["5. Nhập kho & Xuất công trình"]
    S6 --> S7["6. Thi công & Thử áp (WIR)"]
    S7 -->|Có phát sinh| VO["Phụ lục VO"]
    VO --> S4
    S7 --> S8["7. Chạy thử Zone & Bàn giao"]
    S8 --> S9["8. Thu hồi thừa & Quyết toán P&L"]
    S9 --> S10["9. Bảo hành & Bảo trì O&M"]
```

#### Sơ đồ Liên thông Hiện trường → Chi phí → Tài chính Dự án

```mermaid
flowchart LR
    subgraph SITE["Hiện trường & Kho (Hàng ngày)"]
        DSR["Công tác ngày (DSR) & Ca máy"]
        TS["Chấm công & Phụ cấp (Timesheet)"]
        MAT["Xuất / Thu hồi Vật tư Kho"]
        QC["Nghiệm thu WIR / PT / COM"]
    end

    subgraph COST["Chi phí & Ngân sách Dự án"]
        EXP["Chi phí Hiện trường & Ca máy"]
        LAB["Chi phí Lương / Công nhật / Khoán"]
        MATC["Giá vốn Vật tư ròng"]
        BUD["Đối soát Trần Ngân sách (BOQ + VO)"]
    end

    subgraph FIN["Tài chính, Công nợ & P&L"]
        AP["Phải trả (AP): NCC, Thợ, Đội khoán"]
        IPC["Đề nghị Thanh toán (IPC) & Phải thu (AR)"]
        CF["Dòng tiền Dự án (Thu - Chi thực tế)"]
        PNL["Báo cáo Lãi / Lỗ (P&L) Real-time"]
    end

    DSR --> EXP --> AP
    DSR --> LAB
    TS --> LAB --> AP
    MAT --> MATC --> AP
    EXP --> BUD
    LAB --> BUD
    MATC --> BUD
    QC --> IPC --> CF
    DSR --> QC
    AP --> CF
    BUD --> PNL
    IPC --> PNL
```

---

## 4. Bộ Biểu mẫu Chuẩn MEPF áp dụng cho Ngành Tưới ("Form mẫu MEPF")

Để vận hành chuyên nghiệp với Chủ đầu tư / Tổng thầu (đặc biệt ở phân khúc Resort, Biệt thự cao cấp, Farm lớn), mọi biểu mẫu đều hỗ trợ **mã đánh số tự động**, **luồng duyệt (Draft → Pending → Approved/Rejected)**, **đính kèm ảnh hiện trường** và **xuất PDF song ngữ hoặc tiếng Việt chuẩn in ấn**:

| Mã Form | Tên Biểu mẫu (Chuẩn MEPF → Tưới) | Mục đích & Nội dung đặc thù ngành tưới | Giai đoạn |
| :--- | :--- | :--- | :--- |
| **SUR** | Phiếu Khảo sát Hiện trường | Diện tích, nguồn nước, áp suất tĩnh, nguồn điện, cây trồng/cỏ, ảnh/file đính kèm | Tiền dự án |
| **BOQ** | Bảng Dự toán & Chào giá | Chia theo Hạng mục/Zone, quy cách, thương hiệu, xuất xứ, đơn giá Vật tư + Nhân công | Chào giá |
| **SUB** | Trình duyệt Vật tư (Material Submittal) | Đính kèm Datasheet, Catalog, CO/CQ của Bơm, Ống, Van, Đầu tưới, Tủ điều khiển gửi CĐT ký duyệt | Trước thi công |
| **MR / PR** | Yêu cầu Cấp vật tư / Mua hàng | Kiểm tra đối chiếu với định mức BOQ; cảnh báo nếu xin xuất vượt định mức | Chuẩn bị vật tư |
| **MIR** | Biên bản Nghiệm thu Vật tư đầu vào | Kiểm tra đúng chủng loại, kích cỡ, nhãn hiệu theo Submittal khi hàng giao tới công trình | Nhập công trình |
| **DSR** | Báo cáo Thi công & Nhân công Hàng ngày | Ghi nhận đầu việc hoàn thành theo Zone, điểm danh nhân công/OT, ca máy, thời tiết & ảnh hiện trường | Thi công hàng ngày |
| **WIR** | Yêu cầu Nghiệm thu Công việc | Nghiệm thu đào rãnh, đặt ống, đấu hộp van, lắp tủ điện trước khi lấp đất/che khuất | Thi công |
| **PT** | Biên bản Thử áp Đường ống (Pressure Test) | Ghi nhận áp suất thử (VD: $6 - 8\text{ bar}$), thời gian giữ áp, độ sụt áp cho phép trên từng tuyến ống | Trước lấp đất |
| **VO** | Đề nghị Phát sinh (Variation Order) | Phát sinh tăng/giảm số đầu tưới, chuyển tuyến ống, thay đổi vật tư kèm chi phí & thời gian | Trong thi công |
| **COM** | Biên bản Chạy thử & Căn chỉnh Zone (Commissioning) | Test từng Zone/Van, kiểm tra độ phủ phun, áp suất vận hành, cài đặt **Bảng lịch tưới (Controller Program)** | Hoàn thiện |
| **MAT-REC** | Bảng Đối soát Vật tư Cuối công trình | `BOQ được duyệt` vs `Tổng xuất` vs `Hoàn trả` vs `Thực lắp` → Tính % hao hụt thực tế | Quyết toán |
| **HO** | Biên bản Nghiệm thu Bàn giao (Handover) | Xác nhận hoàn thành toàn bộ, bàn giao bản vẽ Hoàn công (As-built), tài liệu O&M, kích hoạt Bảo hành | Bàn giao |
| **IPC** | Đề nghị Thanh toán Giai đoạn | Tổng hợp giá trị hoàn thành theo mốc hợp đồng + VO đã duyệt để thu tiền | Thanh toán |

---

## 5. Phân quyền Người dùng (RBAC)

Hệ thống thiết kế theo các vai trò thực tế của một công ty thi công tưới tự động:

1. **Ban Giám Đốc (Director):** Xem toàn bộ Dashboard doanh thu, dòng tiền, P&L từng dự án; duyệt Báo giá biên lợi nhuận thấp, duyệt PO vượt ngân sách, duyệt VO và Đề nghị chi.
2. **Kinh doanh / Dự án (Sales / BD):** Quản lý CRM, tạo phiếu khảo sát, theo dõi pipeline báo giá, lập hợp đồng và theo dõi thu công nợ khách hàng.
3. **Kỹ sư Thiết kế & Dự toán (Design / QS Engineer):** Quản lý danh mục kỹ thuật, lập thiết kế Zone, dựng BOQ, import từ CAD/Excel, làm hồ sơ Submittal, kiểm tra phát sinh VO.
4. **Chỉ huy trưởng / Kỹ sư Hiện trường (Site Engineer / PM):** Cập nhật nhật ký công trình, tạo Yêu cầu cấp vật tư (MR), lập form QA/QC (MIR, WIR, Thử áp, Commissioning), nghiệm thu khối lượng tổ đội.
5. **Mua hàng & Kho (Procurement & Warehouse):** Xử lý PR, tạo PO, nhập kho, xuất kho công trình, theo dõi hoàn trả vật tư dư, quản lý Serial thiết bị.
6. **Kế toán (Accounting):** Quản lý hóa đơn, IPC, công nợ AR/AP, hạch toán chi phí trực tiếp dự án, tính lãi lỗ quyết toán.
7. **Kỹ thuật Bảo hành / Bảo trì (O&M Technician):** Tiếp nhận ticket bảo hành, thực hiện lịch bảo trì định kỳ trên hiện trường.

---

## 6. Đề xuất Công nghệ (Tech Stack) cho Bước Tiếp theo

Để phù hợp cho **Web ERP nội bộ + thao tác được trên Tablet/Điện thoại ngoài công trình**, đề xuất 2 phương án kiến trúc hiện đại, dễ mở rộng và chi phí vận hành tối ưu:

### Phương án 1: Fullstack TypeScript Unified (Khuyên dùng cho tốc độ ra MVP nhanh)
- **Frontend & Backend:** `Next.js` (App Router, TypeScript) + `Tailwind CSS` + `shadcn/ui` (giao diện bảng BOQ mượt như Excel bằng `TanStack Table`).
- **Database & ORM:** `PostgreSQL` + `Prisma` (hoặc `Drizzle ORM`) — đảm bảo toàn vẹn giao dịch tài chính, kho bãi (ACID).
- **File Storage & PDF:** S3 / MinIO / Supabase Storage (lưu bản vẽ CAD/PDF, ảnh hiện trường) + Export PDF chuẩn Form MEPF (`Playwright` hoặc `@react-pdf/renderer`) + Export Excel (`ExcelJS`).

### Phương án 2: Frontend tách Backend Python (Phù hợp nếu tích hợp sâu tính toán Thủy lực / AutoCAD)
- **Frontend:** `Next.js` hoặc `React` + `TypeScript` + `shadcn/ui`.
- **Backend API:** `Python FastAPI` + `SQLAlchemy` + `PostgreSQL`.
- **Lợi thế:** Dễ nhúng các thư viện Python xử lý file CAD (`ezdxf`), đọc xuất Excel phức tạp, tính toán đường đặc tính bơm (Pump Curve) và tổn thất cột áp Hazen-Williams / Darcy-Weisbach trực tiếp trên server.
