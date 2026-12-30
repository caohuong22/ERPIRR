# Cấu Trúc Dữ Liệu & Kiến Trúc Kỹ Thuật (Data Model & Roadmap)

Tài liệu này mô tả thiết kế cơ sở dữ liệu quan hệ (**PostgreSQL**) cho hệ thống **ERPIRR**, giải quyết các bài toán đặc thù của ngành Thi công Tưới tự động theo chuẩn **MEPF**: *Đơn vị tính kép (Cuộn/Cây ↔ Mét)*, *Bộ lắp ráp Kit*, *Phiên bản BOQ & Phụ lục VO*, *Kiểm soát xuất kho theo định mức*, *Bộ Form QA/QC hiện trường* và *Tính Lãi/Lỗ (P&L) theo từng dự án*.

---

## 1. Sơ Đồ Quan Hệ Thực Thể Cốt Lõi (Core ERD)

```mermaid
erDiagram
    CUSTOMERS ||--o{ PROJECTS : "owns"
    USERS ||--o{ PROJECTS : "manages"
    PROJECTS ||--o{ SITE_SURVEYS : "has"
    PROJECTS ||--o{ IRRIGATION_ZONES : "contains"
    PROJECTS ||--o{ BOQ_VERSIONS : "has"
    BOQ_VERSIONS ||--o{ BOQ_SECTIONS : "grouped_by"
    BOQ_SECTIONS ||--o{ BOQ_LINES : "contains"
    IRRIGATION_ZONES ||--o{ BOQ_LINES : "allocated_to"
    ITEMS ||--o{ BOQ_LINES : "referenced_in"
    ITEMS ||--o{ ITEM_UOM_CONVERSIONS : "converts"
    ITEMS ||--o{ ITEM_KIT_COMPONENTS : "composes"

    PROJECTS ||--o{ CONTRACTS : "governed_by"
    CONTRACTS ||--o{ VARIATION_ORDERS : "amended_by"
    CONTRACTS ||--o{ PAYMENT_MILESTONES : "schedules"
    PROJECTS ||--o{ PROJECT_BUDGETS : "caps_cost"

    PROJECTS ||--o{ MATERIAL_REQUESTS : "requests"
    SUPPLIERS ||--o{ PURCHASE_ORDERS : "supplies"
    MATERIAL_REQUESTS ||--o{ PURCHASE_ORDERS : "fulfills"
    WAREHOUSES ||--o{ STOCK_BALANCES : "holds"
    ITEMS ||--o{ STOCK_BALANCES : "stocked_as"
    PROJECTS ||--o{ STOCK_MOVEMENTS : "consumes_returns"
    WAREHOUSES ||--o{ STOCK_MOVEMENTS : "tracks"

    PROJECTS ||--o{ PROJECT_TASKS : "schedules"
    PROJECTS ||--o{ DAILY_SITE_REPORTS : "logs_daily"
    DAILY_SITE_REPORTS ||--o{ DAILY_WORK_LOGS : "records_work"
    DAILY_SITE_REPORTS ||--o{ LABOR_TIMESHEETS : "tracks_labor"
    WORKERS ||--o{ LABOR_TIMESHEETS : "attends"
    PROJECT_TASKS ||--o{ DAILY_WORK_LOGS : "updates_progress"
    PROJECTS ||--o{ QAQC_FORMS : "inspects_via"
    PROJECTS ||--o{ SUBCONTRACT_ORDERS : "outsources"
    CONTRACTS ||--o{ INVOICES_IPC : "bills"
    PROJECTS ||--o{ PROJECT_EXPENSES : "incurs"
    DAILY_SITE_REPORTS ||--o{ PROJECT_EXPENSES : "generates"
    PROJECTS ||--o{ PAYMENTS : "settles"
    PROJECTS ||--o{ WARRANTY_RECORDS : "activates"
    WARRANTY_RECORDS ||--o{ SERVICE_TICKETS : "logs"
```

---

## 2. Đặc tả Chi tiết Các Nhóm Bảng

### Nhóm A: Hệ thống, Đối tác & Danh mục Vật tư (`Master Data & Catalog`)

| Bảng | Mục đích | Trường dữ liệu trọng yếu |
| :--- | :--- | :--- |
| `users` / `roles` | Tài khoản & phân quyền RBAC | `id`, `full_name`, `email`, `phone`, `role_code` (`DIRECTOR`, `SALES`, `DESIGN`, `PM_SITE`, `WAREHOUSE`, `ACCOUNTING`, `OM_TECH`), `is_active` |
| `customers` | Chủ đầu tư, Tổng thầu, Chủ farm | `id`, `code`, `name`, `customer_type` (`INDIVIDUAL`, `CONTRACTOR`, `FARM`, `DEALER`), `tax_code`, `billing_address`, `credit_limit` |
| `suppliers` | Nhà cung cấp thiết bị tưới, ống | `id`, `code`, `name`, `brand_specialty`, `payment_terms`, `lead_time_days` |
| `items` | Danh mục Vật tư, Kit, Dịch vụ | `id`, `sku`, `part_number` (mã hãng), `name`, `item_type` (`PRODUCT`, `KIT`, `LABOR`, `SERVICE`), `category` (`PUMP`, `FILTER`, `VALVE`, `CONTROLLER`, `SPRINKLER`, `DRIP`, `PIPE`, `FITTING`, `FERTIGATION`, `ELECTRICAL`), `brand`, `base_uom` (`m`, `pcs`, `set`, `day`), `specs_json` (đường kính, ren, áp lực PN, lưu lượng), `standard_cost`, `list_price`, `track_serial` (bool) |
| `item_uom_conversions` | Quy đổi đơn vị tính | `id`, `item_id`, `uom_name` (`Cuộn 200m`, `Cây 4m`, `Hộp 50c`), `factor_to_base` (`200`, `4`, `50`), `is_default_purchase`, `is_default_sale` |
| `item_kit_components` | Cấu thành Bộ lắp ráp (Kit BOM) | `id`, `kit_item_id`, `component_item_id`, `quantity_per_kit`, `uom`, `note` |
| `item_substitutes` | Vật tư thay thế tương đương | `id`, `item_id`, `substitute_item_id`, `equivalence_note` (VD: tương đương Rain Bird 1804 <-> Hunter PSU-04) |

> **Quy tắc Vàng cho Dual UOM (Ống cuộn / Cây ↔ Mét):**
> Toàn bộ số dư tồn kho (`stock_balances`) và sổ cái kho (`stock_movements`) luôn quy đổi và lưu theo **Đơn vị cơ sở nhỏ nhất (`base_uom`, ví dụ: `m` hoặc `pcs`)**. Khi nhân viên nhập/xuất chọn `2 Cuộn (200m)`, hệ thống lưu cả `input_qty = 2`, `input_uom = 'Cuộn 200m'` lẫn `base_qty = 400`, `base_uom = 'm'`. Nhờ đó xuất nguyên cuộn rồi trả lại `35m` dây dư sẽ không bao giờ bị lẻ số thập phân!

---

### Nhóm B: Dự án, Khảo sát & Thiết kế Kỹ thuật (`Project & Engineering`)

| Bảng | Mục đích | Trường dữ liệu trọng yếu |
| :--- | :--- | :--- |
| `projects` | Hồ sơ dự án trung tâm | `id`, `code` (`PRJ-2026-001`), `name`, `customer_id`, `segment` (`LANDSCAPE`, `AGRICULTURE`), `status` (`LEAD`, `SURVEYING`, `QUOTING`, `SIGNED`, `EXECUTING`, `COMMISSIONING`, `HANDED_OVER`, `WARRANTY`, `CLOSED`, `CANCELLED`), `site_address`, `total_area_m2`, `pm_user_id`, `design_user_id`, `start_date`, `target_end_date` |
| `site_surveys` | Phiếu khảo sát hiện trường | `id`, `project_id`, `survey_no`, `survey_date`, `water_source` (`CITY`, `WELL`, `POND`, `TANK`), `static_pressure_bar`, `flow_available_m3h`, `power_supply` (`1P_220V`, `3P_380V`, `SOLAR`), `crop_or_landscape_type`, `notes`, `attachments_json` |
| `irrigation_zones` | Danh sách Zone / Lô tưới | `id`, `project_id`, `zone_code` (`Z01`, `BLOCK-A`), `zone_name`, `area_m2`, `emitter_type` (`SPRAY`, `ROTOR`, `BUBBLER`, `DRIP_LINE`, `MICRO_SPRINKLER`), `design_flow_m3h`, `working_pressure_bar`, `valve_size`, `controller_station_no`, `schedule_note` |
| `boq_versions` | Phiên bản Dự toán / Báo giá | `id`, `project_id`, `version_no` (`1`, `2`...), `title`, `status` (`DRAFT`, `SUBMITTED`, `APPROVED`, `REJECTED`, `SUPERSEDED`), `total_cost`, `total_sell_before_tax`, `vat_amount`, `total_sell_after_tax`, `margin_percent`, `approved_by`, `approved_at` |
| `boq_sections` | Nhóm hạng mục (WBS cây) | `id`, `boq_version_id`, `parent_section_id`, `sort_order`, `section_code`, `title` (VD: `I. Trạm bơm`, `II. Đường ống trục`, `III. Các Zone tưới`) |
| `boq_lines` | Dòng chi tiết BOQ | `id`, `boq_version_id`, `section_id`, `zone_id` (nullable), `item_id`, `description_override`, `qty`, `uom`, `wastage_pct`, `effective_qty` (`qty * (1 + wastage_pct)`), `unit_cost`, `unit_sell_price`, `line_cost`, `line_total`, `kit_snapshot_json` (lưu ảnh chụp cấu thành Kit tại thời điểm báo giá) |

---

### Nhóm C: Hợp đồng, Phát sinh VO & Ngân sách (`Contracts & Variations`)

| Bảng | Mục đích | Trường dữ liệu trọng yếu |
| :--- | :--- | :--- |
| `contracts` | Hợp đồng thi công đã ký | `id`, `contract_no`, `project_id`, `approved_boq_version_id`, `signed_date`, `original_value`, `current_value` (gồm VO), `retention_pct` (VD: `5%`), `warranty_months` (VD: `12` hoặc `24`), `status` (`ACTIVE`, `COMPLETED`, `TERMINATED`) |
| `variation_orders` | Phụ lục phát sinh (VO) | `id`, `vo_no`, `contract_id`, `project_id`, `reason` (`CLIENT_CHANGE`, `SITE_CONDITION`, `TECH_ADJUSTMENT`), `status` (`DRAFT`, `SUBMITTED`, `APPROVED`, `REJECTED`), `cost_delta`, `sell_delta`, `days_extension`, `approved_at` |
| `variation_order_lines` | Chi tiết dòng tăng/giảm của VO | `id`, `vo_id`, `action` (`ADD`, `MODIFY`, `REMOVE`), `target_boq_line_id` (nullable), `zone_id`, `item_id`, `qty_delta`, `uom`, `unit_cost`, `unit_sell_price` |
| `project_budgets` | Ngân sách chuẩn theo nhóm chi phí | `id`, `project_id`, `cost_category` (`MATERIAL`, `INTERNAL_LABOR`, `CASUAL_LABOR`, `SUBCONTRACT`, `EQUIPMENT_RENTAL`, `SITE_OVERHEAD`), `baseline_amount` (từ BOQ), `vo_adjusted_amount`, `current_cap_amount` |
| `payment_milestones` | Lịch thanh toán theo tiến độ | `id`, `contract_id`, `sequence_no`, `milestone_name`, `percentage`, `amount`, `trigger_condition` (`ON_SIGN`, `ON_DELIVERY`, `ON_PRESSURE_TEST`, `ON_HANDOVER`, `AFTER_WARRANTY`), `due_date`, `status` |

---

### Nhóm D: Mua sắm, Kho & Vật tư Công trình (`Procurement & Inventory`)

| Bảng | Mục đích | Trường dữ liệu trọng yếu |
| :--- | :--- | :--- |
| `warehouses` | Kho tổng, Kho nhánh, Kho công trình | `id`, `code`, `name`, `warehouse_type` (`MAIN`, `BRANCH`, `SITE`), `project_id` (nếu là kho công trình) |
| `material_requests` | Phiếu yêu cầu cấp/mua vật tư (MR/PR) | `id`, `mr_no`, `project_id`, `requested_by`, `needed_date`, `request_type` (`ISSUE_FROM_STOCK`, `PURCHASE`), `status` (`DRAFT`, `PENDING_APPROVAL`, `APPROVED`, `FULFILLED`), `over_boq_flag` (cảnh báo vượt định mức BOQ) |
| `material_request_lines` | Dòng chi tiết vật tư yêu cầu | `id`, `mr_id`, `item_id`, `zone_id`, `requested_qty`, `uom`, `base_qty`, `boq_allowed_base_qty`, `already_issued_base_qty` |
| `purchase_orders` | Đơn đặt hàng NCC (PO) | `id`, `po_no`, `supplier_id`, `project_id` (nullable nếu mua chung kho), `status` (`DRAFT`, `SENT`, `PARTIAL_RECEIVED`, `RECEIVED`, `CLOSED`), `expected_delivery_date`, `total_amount` |
| `purchase_order_lines` | Chi tiết PO | `id`, `po_id`, `item_id`, `qty`, `uom`, `base_qty`, `unit_price`, `received_base_qty` |
| `stock_balances` | Tồn kho tức thời theo Kho & Dự án | `id`, `warehouse_id`, `item_id`, `project_id` (nullable = hàng tự do), `on_hand_base_qty`, `reserved_base_qty` |
| `stock_movements` | Sổ cái Nhập - Xuất - Trả - Chuyển kho | `id`, `doc_no`, `movement_type` (`GRN_PO`, `ISSUE_PROJECT`, `RETURN_PROJECT`, `TRANSFER`, `ADJUSTMENT`), `from_warehouse_id`, `to_warehouse_id`, `project_id`, `reference_doc_id`, `status`, `created_by`, `posted_at` |
| `stock_movement_lines` | Chi tiết dòng xuất/nhập kho | `id`, `movement_id`, `item_id`, `input_qty`, `input_uom`, `base_qty`, `unit_cost_at_posting`, `total_cost` |
| `equipment_serials` | Quản lý Serial thiết bị chính | `id`, `item_id`, `serial_no`, `po_id`, `current_warehouse_id`, `assigned_project_id`, `warranty_expiry_date`, `status` (`IN_STOCK`, `INSTALLED`, `UNDER_REPAIR`) |

> **Giải pháp tự động rã Kit khi Xuất kho:**
> Trong BOQ lưu dòng `KIT-ROTOR-01` (số lượng 20 bộ). Khi kỹ sư tạo `MR` từ BOQ hoặc Thủ kho xuất kho (`ISSUE_PROJECT`), hệ thống tự động đọc `kit_snapshot_json` để tạo danh sách xuất trừ kho gồm 20 Thân Rotor + 20 Bộ béc + 20 Khớp nối mềm + 20 Đai khởi thủy, nhưng vẫn ghi nhận liên kết về dòng BOQ gốc để đối soát hoàn công!

---

### Nhóm E: Thi công, Công tác Hàng ngày, Nhân công & Form QA/QC (`Execution, Workforce & QA/QC`)

| Bảng | Mục đích | Trường dữ liệu trọng yếu |
| :--- | :--- | :--- |
| `work_item_catalog` | Thư viện công tác thi công chuẩn | `id`, `code`, `name` (Đào rãnh, Đi ống chính, Lắp béc, Đấu tủ...), `uom` (`m`, `điểm`, `cụm`, `bộ`), `default_piece_rate`, `norm_man_hours` |
| `project_tasks` | Tiến độ thi công (WBS) & Mục tiêu | `id`, `project_id`, `parent_task_id`, `zone_id`, `phase_code`, `title`, `target_qty`, `completed_qty`, `uom`, `planned_start`, `planned_end`, `actual_start`, `actual_end`, `progress_pct`, `status` |
| `daily_site_reports` | Phiếu Nhật ký công trình hàng ngày (DSR) | `id`, `report_no`, `project_id`, `report_date`, `weather_am`, `weather_pm`, `total_workers`, `equipment_usage_json` (ca máy đào/máy hàn), `issues_blockers`, `status` (`DRAFT`, `SUBMITTED`, `APPROVED`), `created_by` |
| `daily_work_logs` | Chi tiết Công tác thi công trong ngày | `id`, `dsr_id`, `project_id`, `task_id`, `zone_id`, `work_item_id`, `team_or_subcontractor_id`, `qty_done_today`, `uom`, `work_status` (`IN_PROGRESS`, `READY_FOR_WIR`, `BLOCKED`), `photos_json`, `notes` |
| `workers` | Hồ sơ Nhân công (Nội bộ & Thời vụ) | `id`, `code`, `full_name`, `worker_type` (`INTERNAL_TECH`, `DAILY_CASUAL`), `skill_level` (`LEAD`, `WORKER`, `HELPER`), `phone`, `daily_wage_rate`, `monthly_base_salary`, `default_site_allowance`, `is_active` |
| `labor_timesheets` | Bảng Chấm công & Tăng ca theo ngày/dự án | `id`, `dsr_id` (nullable), `project_id`, `worker_id`, `work_date`, `work_units` (`1.0`, `0.5`), `overtime_hours`, `site_allowance_amount`, `computed_labor_cost`, `settlement_id` (nullable), `assigned_work_note`, `approved_by` |
| `labor_advances_settlements` | Tạm ứng & Chốt bảng thanh toán lương/công nhật | `id`, `doc_no`, `project_id`, `worker_id`, `tx_type` (`ADVANCE`, `WEEKLY_PAYOUT`, `MONTHLY_ALLOCATION`, `ALLOWANCE_CLAIM`), `gross_amount`, `deducted_advance_amount`, `net_payable_amount`, `period_from`, `period_to`, `payment_id` (nullable), `status`, `paid_at` |
| `qaqc_forms` | Kho lưu trữ chuẩn các Form mẫu MEPF | `id`, `form_no`, `project_id`, `zone_id` (nullable), `form_type` (`SUBMITTAL`, `MIR`, `WIR`, `PRESSURE_TEST`, `COMMISSIONING`, `HANDOVER`), `title`, `status` (`DRAFT`, `SUBMITTED`, `APPROVED`, `REJECTED_REWORK`), `form_payload_json` (cấu trúc động theo từng loại form), `attachments_json`, `signed_by_client_name`, `signed_at` |
| `subcontractors` | Danh sách Đội thi công / Thầu phụ | `id`, `code`, `name`, `specialty` (`EXCAVATION`, `PIPING`, `ELECTRICAL_PUMP`), `phone`, `bank_account` |
| `subcontract_orders` | Hợp đồng giao khoán nhân công | `id`, `order_no`, `project_id`, `subcontractor_id`, `scope_description`, `pricing_mode` (`UNIT_RATE`, `LUMP_SUM`), `contract_amount`, `status` |
| `subcontract_progress` | Bảng chấm khối lượng thanh toán đội | `id`, `subcontract_order_id`, `period_no`, `linked_work_logs_total_qty`, `work_done_pct`, `certified_amount`, `retention_held_amount`, `net_payable_amount`, `payment_id` (nullable), `approved_by` |

> **Cơ chế Liên thông Tự động từ Hiện trường lên Tiến độ & Tài chính:**
> 1. Khi Chỉ huy trưởng duyệt `daily_work_logs`, hệ thống tự động cộng `qty_done_today` vào `project_tasks.completed_qty` để cập nhật `% Tiến độ` thực tế của từng Zone/Hạng mục và làm căn cứ chốt khối lượng cho đội khoán (`subcontract_progress`) cũng như hồ sơ thanh toán với Chủ đầu tư (`invoices_ipc`).
> 2. Khi duyệt `labor_timesheets`, hệ thống tính ngay `computed_labor_cost` (công nhật/lương nội bộ quy đổi + OT + phụ cấp công trình) đổ vào **Chi phí Nhân công trên P&L** và gom sang bảng chốt thanh toán `labor_advances_settlements` (tự động trừ tiền đã tạm ứng trước khi tạo phiếu chi `payments`).
> 3. Ca máy thuê ngoài và chi phí phát sinh trong ngày trên `daily_site_reports` được đẩy thẳng thành `project_expenses` (gắn `dsr_id`) để Kế toán duyệt chi và hạch toán vào ngân sách dự án.

**Ví dụ `form_payload_json` đặc thù ngành tưới trong bảng `qaqc_forms`:**
- Với `form_type = 'PRESSURE_TEST'`: Lưu `{ pipe_line_name, pipe_material, nominal_pressure_pn, test_pressure_bar: 7.5, duration_minutes: 60, pressure_drop_bar: 0.1, result: "PASS" }`.
- Với `form_type = 'COMMISSIONING'`: Lưu danh sách từng Zone `{ zone_code, actual_pressure_bar, measured_flow_m3h, coverage_check: "OK", controller_program: "Prog A - 05:30 AM - 15 mins", rain_sensor_tested: true }`.

---

### Nhóm F: Tài chính Dự án, Công nợ & Bảo trì (`Finance & O&M`)

| Bảng | Mục đích | Trường dữ liệu trọng yếu |
| :--- | :--- | :--- |
| `invoices_ipc` | Đề nghị thanh toán & Hóa đơn bán ra | `id`, `ipc_no`, `project_id`, `contract_id`, `milestone_id`, `gross_amount`, `retention_deducted`, `previous_billed_amount`, `net_payable_amount`, `status` (`DRAFT`, `SUBMITTED`, `INVOICED`, `PARTIAL_PAID`, `PAID`), `due_date` |
| `payments` | Phiếu Thu / Chi liên kết công nợ & Dòng tiền | `id`, `payment_no`, `direction` (`INBOUND_AR`, `OUTBOUND_AP`), `project_id`, `target_type` (`CUSTOMER`, `SUPPLIER`, `SUBCONTRACTOR`, `WORKER`, `EXPENSE_CLAIM`), `target_id`, `reference_doc_id`, `amount`, `payment_method`, `payment_date` |
| `project_expenses` | Chi phí hiện trường (Ca máy, Xăng xe, Ăn ở, Mua vặt) | `id`, `expense_no`, `project_id`, `dsr_id` (nullable), `submitted_by_user_id`, `expense_category` (`EQUIPMENT_RENTAL`, `FUEL`, `TRAVEL`, `ACCOMMODATION`, `LOCAL_PURCHASE`, `SITE_MISC`), `amount`, `expense_date`, `receipt_url`, `status` (`SUBMITTED`, `APPROVED`, `PAID`), `payment_id` (nullable), `approved_by` |
| `warranty_records` | Sổ bảo hành kích hoạt khi Handover | `id`, `project_id`, `contract_id`, `handover_form_id`, `start_date`, `end_date`, `maintenance_frequency` (`NONE`, `MONTHLY`, `QUARTERLY`), `next_pm_date` |
| `service_tickets` | Ticket bảo hành / bảo trì định kỳ | `id`, `ticket_no`, `warranty_record_id`, `project_id`, `ticket_type` (`WARRANTY_FIX`, `SCHEDULED_PM`, `PAID_SERVICE`), `issue_description`, `assigned_to`, `scheduled_date`, `resolved_at`, `parts_used_cost`, `charge_amount`, `status` |

---

## 3. Tài chính Dự án: Kiểm soát Ngân sách, P&L & Dòng tiền Real-time

Hệ thống theo dõi song song **2 bức tranh tài chính** cho từng `project_id` ngay trong lúc đang thi công (không đợi kết thúc công trình):

### 3.1. Bảng Hiệu quả Dự án (Project P&L & Budget Variance)
- **Doanh thu hợp đồng hiện hành** = `contracts.original_value + SUM(approved variation_orders.sell_delta)`
- **Chi phí Vật tư thực tế** = `SUM(stock_movements[ISSUE_PROJECT].total_cost) - SUM(stock_movements[RETURN_PROJECT].total_cost)`
- **Chi phí Nhân công trực tiếp (Nội bộ & Thời vụ)** = `SUM(labor_timesheets.computed_labor_cost)`
- **Chi phí Thầu phụ / Đội khoán** = `SUM(subcontract_progress.certified_amount)`
- **Chi phí Hiện trường & Ca máy** = `SUM(project_expenses[APPROVED/PAID].amount)`
- **Lãi gộp Dự án thực tế** = `Doanh thu nghiệm thu/Hợp đồng - (Vật tư thực tế + Nhân công trực tiếp + Thầu phụ + Chi phí hiện trường)`
- **Cảnh báo vượt trần Ngân sách (`project_budgets`):** So sánh từng nhóm chi phí thực tế với `current_cap_amount` để chỉ rõ dự án đang lạm chi ở khâu nào (*Vượt vật tư* hay *Vượt nhân công/ca máy*).

### 3.2. Dòng tiền Dự án Thực tế (Project Cashflow)
- **Tiền Vào (Cash In)** = `SUM(payments[INBOUND_AR].amount)` (Tạm ứng + Các đợt IPC đã thu + Thu hồi Retention)
- **Tiền Ra (Cash Out)** = `SUM(payments[OUTBOUND_AP].amount)` (Trả NCC vật tư + Tạm ứng/Trả lương công nhật & phân bổ nội bộ + Thanh toán đội khoán + Hoàn ứng chi phí hiện trường)
- **Số dư Dòng tiền Ròng Dự án** = `Tiền Vào - Tiền Ra` → Cảnh báo sớm nếu dự án đang bị âm vốn lưu động để Kế toán & Kinh doanh thúc đẩy xuất IPC thu tiền đợt tiếp theo.

---

## 4. Lộ trình Triển khai Đề xuất (Phased Delivery)

Để nhanh chóng đưa vào sử dụng thực tế mà không bị quá tải tính năng ngay từ đầu, đề xuất chia thành **3 Giai đoạn (Phases)**:

### Phase 1 — Core MEPF & Irrigation MVP (Xương sống dự án)
- **M4:** Danh mục Vật tư chuẩn ngành tưới + Dual UOM (Cuộn/Cây ↔ Mét) + Bộ Kit lắp ráp.
- **M1 & M2:** Quản lý Khách hàng, Khảo sát, Khai báo Zone tưới, Lập BOQ nhiều phiên bản + Import/Export Excel.
- **M3:** Hợp đồng, Phụ lục phát sinh (VO), Mốc thanh toán.
- **M6 (Cốt lõi):** Kho Tổng & Xuất kho theo định mức BOQ + Thu hồi vật tư thừa công trình.

### Phase 2 — Chuỗi cung ứng, Thi công Hiện trường & Form MEPF
- **M5:** Đề nghị mua vật tư tự động từ thiếu hụt BOQ (`PR -> PO -> Nhập kho GRN`).
- **M7:** Tiến độ 6 bước, Báo cáo Công tác Thi công Hàng ngày (DSR + Sản lượng theo Zone + Ảnh hiện trường) & Bộ **Form QA/QC chuẩn** (`Submittal`, `MIR`, `WIR`, `Thử áp`, `Commissioning Zone`, `Handover`) kèm xuất PDF.
- **M8:** Quản lý Nhân công (Chấm công nội bộ theo dự án, Công nhật thời vụ, Tạm ứng/Phụ cấp) & Giao khoán, Chấm khối lượng đội thi công.

### Phase 3 — Tài chính Chuyên sâu, P&L & Hậu mãi O&M
- **M9:** Đề nghị thanh toán IPC, theo dõi giữ lại bảo hành (Retention 5%), Công nợ AR/AP và **Dashboard Lãi/Lỗ (P&L) Dự án Real-time**.
- **M10:** Kích hoạt Sổ bảo hành, Quản lý Ticket sự cố & Nhắc lịch bảo trì định kỳ (Cảnh quan/Nông nghiệp).
