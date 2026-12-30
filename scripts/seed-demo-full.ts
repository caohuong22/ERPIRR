/**
 * Seed dữ liệu mẫu ERPIRR đầy đủ A–Z ngành thi công hệ thống tưới tự động.
 * Chạy trên CSDL RIÊNG (không đụng dữ liệu thật prisma/dev.db):
 *
 *   DATABASE_URL="file:./demo.db" npx prisma db push --skip-generate
 *   DATABASE_URL="file:./demo.db" npx tsx scripts/seed-demo-full.ts
 *
 * Quy mô: 30 dự án, 30 nhân công thời vụ (+8 thợ nội bộ), 10 kỹ sư, 1 kế toán,
 * 2 thủ kho, 1 CEO; ~50 SKU Rain Bird / Hunter / Netafim / Azud / Tiền Phong...
 * Dữ liệu được tạo lặp lại được: xoá prisma/demo.db rồi chạy lại.
 */
import { randomBytes, scryptSync } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const YEAR = 2026;
const seq = new Map<string, number>();

function docNo(prefix: string, includeYear = true, pad = 5): string {
  const next = (seq.get(prefix) ?? 0) + 1;
  seq.set(prefix, next);
  return includeYear
    ? `${prefix}-${YEAR}-${String(next).padStart(pad, "0")}`
    : `${prefix}-${String(next).padStart(pad, "0")}`;
}

function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const derived = scryptSync(password, salt, 64);
  return `scrypt$${salt.toString("hex")}$${derived.toString("hex")}`;
}

function rngFactory(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = rngFactory(20261230);
const pick = <T,>(arr: T[]): T => arr[Math.floor(rnd() * arr.length)];
const between = (min: number, max: number) => min + rnd() * (max - min);
const round = (n: number, digits = 0) => {
  const m = 10 ** digits;
  return Math.round(n * m) / m;
};
const daysAgo = (n: number) => new Date(Date.UTC(YEAR, 11, 30) - n * 86400000);
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

function laborCost(workerType: string, monthlyBaseSalary: number, dailyWageRate: number, workUnits: number, ot: number, allowance: number) {
  const base = workerType === "INTERNAL_TECH" ? monthlyBaseSalary / 26 : dailyWageRate;
  return Math.round(base * workUnits + (base / 8) * 1.5 * ot + allowance);
}

function calcPayroll(gross: number, insuranceSalary: number, dependents: number) {
  const insBase = insuranceSalary > 0 ? Math.min(insuranceSalary, 46_800_000) : 0;
  const insEmp = Math.round(insBase * 0.105);
  const taxable = Math.max(0, gross - insEmp - 11_000_000 - dependents * 4_400_000);
  const brackets = [
    [5_000_000, 0.05],
    [10_000_000, 0.1],
    [18_000_000, 0.15],
    [32_000_000, 0.2],
    [52_000_000, 0.25],
    [80_000_000, 0.3],
    [Infinity, 0.35],
  ];
  let tax = 0;
  let prev = 0;
  let rem = taxable;
  for (const [limit, rate] of brackets) {
    if (rem <= 0) break;
    const part = Math.min(rem, limit - prev);
    tax += part * rate;
    rem -= part;
    prev = limit;
  }
  return { insEmp, insEmployer: Math.round(insBase * 0.215), taxable, tax: Math.round(tax), net: Math.round(gross - insEmp - tax) };
}

async function main() {
  console.log("=== Bắt đầu seed ERPIRR DEMO (30 dự án, đầy đủ nghiệp vụ A-Z) ===");
  const pass = hashPassword("erpirr123");

  // ------------------------------------------------------------------
  // 1. ĐỊA GIỚI, NGƯỜI DÙNG, VÍ
  // ------------------------------------------------------------------
  const provinces = [
    { code: 100001, name: "TP. Hà Nội", shortCode: "HN" },
    { code: 200001, name: "TP. Hồ Chí Minh", shortCode: "HCM" },
    { code: 300001, name: "TP. Đà Nẵng", shortCode: "DN" },
    { code: 400001, name: "Tỉnh Bình Dương", shortCode: "BD" },
    { code: 500001, name: "Tỉnh Đồng Nai", shortCode: "ĐN" },
    { code: 600001, name: "Tỉnh Lâm Đồng", shortCode: "LD" },
    { code: 700001, name: "TP. Cần Thơ", shortCode: "CT" },
    { code: 800001, name: "TP. Hải Phòng", shortCode: "HP" },
  ];
  await prisma.province.createMany({ data: provinces });
  const communes = [
    { code: 1000101, name: "Xã Đông Anh", provinceCode: 100001 },
    { code: 1000102, name: "Xã Thạch Thất", provinceCode: 100001 },
    { code: 2000101, name: "Xã Bình Chánh", provinceCode: 200001 },
    { code: 2000102, name: "Xã Củ Chi", provinceCode: 200001 },
    { code: 3000101, name: "Xã Hòa Vang", provinceCode: 300001 },
    { code: 4000101, name: "Xã Thuận An", provinceCode: 400001 },
    { code: 5000101, name: "Xã Nhơn Trạch", provinceCode: 500001 },
    { code: 6000101, name: "Xã Đức Trọng", provinceCode: 600001 },
    { code: 7000101, name: "Xã Bình Thủy", provinceCode: 700001 },
    { code: 8000101, name: "Xã Kiến Thụy", provinceCode: 800001 },
  ];
  await prisma.commune.createMany({ data: communes });
  await prisma.oldAlias.createMany({
    data: [
      { keyword: "Hà Nội", keywordNormalized: "ha noi", type: "PROVINCE", provinceCode: 100001 },
      { keyword: "Sài Gòn", keywordNormalized: "sai gon", type: "PROVINCE", provinceCode: 200001 },
      { keyword: "Đà Nẵng", keywordNormalized: "da nang", type: "PROVINCE", provinceCode: 300001 },
    ],
  });

  const users: Array<{ id: string; name: string; email: string; role: string }> = [
    { id: "u_ceo", name: "Cao Hưởng (CEO)", email: "director@erpirr.vn", role: "DIRECTOR" },
    { id: "u_acc", name: "Nguyễn Thu Hà (Kế toán)", email: "accounting@erpirr.vn", role: "ACCOUNTING" },
    { id: "u_wh1", name: "Trần Đức Mạnh (Thủ kho chính)", email: "warehouse1@erpirr.vn", role: "WAREHOUSE" },
    { id: "u_wh2", name: "Lê Thị Kim Anh (Thủ kho công trình)", email: "warehouse2@erpirr.vn", role: "WAREHOUSE" },
  ];
  const engNames = [
    "Phạm Anh Dũng", "Nguyễn Minh Tuấn", "Võ Quốc Bảo", "Đặng Hồng Nam", "Bùi Văn Hùng",
    "Trần Thanh Phong", "Lê Đức Khôi", "Hoàng Gia Huy", "Đỗ Quang Vinh", "Ngô Thị Lan Anh",
  ];
  const engRoles = ["PM_SITE", "PM_SITE", "PM_SITE", "PM_SITE", "PM_SITE", "DESIGN", "DESIGN", "DESIGN", "OM_TECH", "SALES"];
  engNames.forEach((name, i) => {
    users.push({
      id: `u_eng${String(i + 1).padStart(2, "0")}`,
      name,
      email: `eng${String(i + 1).padStart(2, "0")}@erpirr.vn`,
      role: engRoles[i],
    });
  });
  await prisma.user.createMany({
    data: users.map((u) => ({ ...u, passwordHash: pass, isActive: true })),
  });
  for (const u of users) {
    await prisma.engineerWallet.create({
      data: {
        userId: u.id,
        balance: round(between(1_500_000, 18_000_000), -3),
        advanceLimit: 30_000_000,
      },
    });
  }

  // 30 nhân công thời vụ + 8 thợ kỹ thuật nội bộ (để tính BHXH/TNCN)
  const casualNames = [
    "Nguyễn Văn Tý", "Trần Văn Sáu", "Lê Văn Bé", "Phạm Văn Tám", "Hoàng Văn Lợi",
    "Đặng Văn Rù", "Bùi Văn Xanh", "Đỗ Văn Chuyển", "Võ Văn Khỏe", "Hồ Văn Đen",
    "Ngô Văn Hạnh", "Dương Văn Lành", "Lý Văn Cường", "Phan Văn Dũng", "Đinh Văn Thành",
    "Tô Văn Hùng", "Cao Văn Đạt", "Triệu Văn Sơn", "Rapk Văn Lâm", "Ypon Văn Kính",
    "Mai Văn Hòa", "Nông Văn Tính", "Pù Văn Đang", "Lương Văn Giỏi", "Sầm Văn Khoai",
    "Vàng Văn Sềnh", "Lò Văn Pình", "Quách Văn Toàn", "Bế Văn Xín", "Phù Văn Lếnh",
  ];
  const internalNames = [
    "Nguyễn Kỹ Thuật A", "Trần Điện Tưới B", "Lê Thợ Hàn C", "Phạm Lắp Đặt D",
    "Võ Vận Hành E", "Đặng Tủ Điều Khiển F", "Bùi Cơ Khí G", "Hoàng Thợ Ống H",
  ];
  const workers: Array<{ id: string; code: string; fullName: string; workerType: string; dailyWageRate: number; monthlyBaseSalary: number; defaultSiteAllowance: number; insuranceSalary: number; dependentCount: number }> = [];
  casualNames.forEach((fullName, i) => {
    const n = String(i + 1).padStart(2, "0");
    workers.push({
      id: `w_cas${n}`, code: `CN-${n}`, fullName, workerType: "DAILY_CASUAL",
      dailyWageRate: 350_000 + (i % 5) * 45_000, monthlyBaseSalary: 0,
      defaultSiteAllowance: 80_000 + (i % 3) * 20_000, insuranceSalary: 0, dependentCount: i % 3,
    });
  });
  internalNames.forEach((fullName, i) => {
    const n = String(i + 1).padStart(2, "0");
    workers.push({
      id: `w_int${n}`, code: `NV-${n}`, fullName, workerType: "INTERNAL_TECH",
      dailyWageRate: 0, monthlyBaseSalary: 11_000_000 + i * 1_200_000,
      defaultSiteAllowance: 120_000, insuranceSalary: 10_000_000 + i * 1_000_000, dependentCount: i % 3,
    });
  });
  await prisma.worker.createMany({ data: workers.map((w) => ({ ...w, skillLevel: w.workerType === "INTERNAL_TECH" ? "LEAD" : pick(["WORKER", "HELPER"]), isActive: true })) });

  // ------------------------------------------------------------------
  // 2. KHÁCH HÀNG, NCC, KHO, DANH MỤC VẬT TƯ RAIN BIRD / HUNTER / ...
  // ------------------------------------------------------------------
  const customerDefs = [
    ["CĐT Biệt thự Vinhomes Riverside", "INDIVIDUAL"], ["Resort Hòa Bình Lakeside", "CONTRACTOR"],
    ["Trang trại Sầu Riêng Đắk Lắk", "FARM"], ["Công ty Cảnh quan Sài Gòn Xanh", "CONTRACTOR"],
    ["Đại lý Thiết bị Tưới Miền Nam", "DEALER"], ["Trang trại Thanh Long Bình Thuận", "FARM"],
    ["Khu Resort Phú Quốc Sunset", "CONTRACTOR"], ["Biệt thự Đô Thị Sài Gòn", "INDIVIDUAL"],
    ["Nông trại Cà Phê Đức Trọng", "FARM"], ["Công viên Cảnh quan Đà Nẵng", "CONTRACTOR"],
    ["Tổng thầu Xây dựng Hòa Bình", "CONTRACTOR"], ["Trang trại Rau Công Nghệ Cao Bình Dương", "FARM"],
  ] as const;
  const customers = customerDefs.map(([name, type], i) => ({
    id: `cust${String(i + 1).padStart(2, "0")}`,
    code: `KH-${String(i + 1).padStart(3, "0")}`,
    name, customerType: type,
    phone: `09${String(10 + i).padStart(2, "0")}${String(100000 + i * 7331).slice(0, 6)}`,
    email: `kh${i + 1}@demo.vn`, taxCode: `010${String(1000000 + i * 137)}`,
    creditLimit: 200_000_000,
  }));
  await prisma.customer.createMany({ data: customers });

  const supplierDefs = [
    ["Công ty TNHH Phân Phối Rain Bird VN", "RAIN BIRD"], ["Đại lý Hunter Việt Nam", "HUNTER"],
    ["Netafim Irrigation Vietnam", "NETAFIM"], ["Azud Filtration VN", "AZUD"],
    ["Công ty CP Máy Bơm Tiền Phong", "TIỀN PHONG"], ["Công ty Ống Nhựa Sài Gòn", "PIPE"],
    ["Tổng Kho Điện & Điều Khiển Tưới", "ELECTRICAL"], ["Công ty Thiết Bị Tưới Hải Vân", "GENERAL"],
  ] as const;
  const suppliers = supplierDefs.map(([name, brand], i) => ({
    id: `sup${String(i + 1).padStart(2, "0")}`, code: `NCC-${String(i + 1).padStart(3, "0")}`,
    name, brandSpecialty: brand, phone: `028${String(30000000 + i * 12345)}`,
    paymentTerms: i % 2 === 0 ? "30 ngày" : "45 ngày", leadTimeDays: 5 + i * 2,
  }));
  await prisma.supplier.createMany({ data: suppliers });

  const warehouses = [
    { id: "wh01", code: "KHO-CHUNG", name: "Kho Tổng Công Ty", warehouseType: "MAIN", projectId: null },
    { id: "wh02", code: "KHO-HN", name: "Kho Miền Bắc (Hà Nội)", warehouseType: "BRANCH", projectId: null },
    { id: "wh03", code: "KHO-DN", name: "Kho Miền Trung (Đà Nẵng)", warehouseType: "SITE", projectId: null },
  ];
  await prisma.warehouse.createMany({ data: warehouses });

  type ItemDef = {
    sku: string; name: string; category: string; brand: string; baseUom: string;
    cost: number; price: number; supplierIdx: number; min: number; max: number;
    serial?: boolean; pack?: { name: string; factor: number };
    specs?: string; kit?: Array<[string, number]>;
  };
  const itemDefs: ItemDef[] = [
    // Rain Bird
    { sku: "RB-1804-SAM", name: "Đầu tưới Spray Rain Bird 1804-SAM (góc 90°)", category: "SPRINKLER", brand: "Rain Bird", baseUom: "cái", cost: 62_000, price: 105_000, supplierIdx: 0, min: 300, max: 3000, specs: "Áp 1.4–3.5 bar · Lưu lượng 0.45 m³/h · Bán kính 4.3m" },
    { sku: "RB-5004-PC", name: "Đầu tưới Rotor Rain Bird 5004-PC", category: "SPRINKLER", brand: "Rain Bird", baseUom: "cái", cost: 245_000, price: 390_000, supplierIdx: 0, min: 80, max: 800, specs: "Áp 2.1–4.5 bar · Bán kính 8–15m · Góc 40–360°" },
    { sku: "RB-7005", name: "Đầu tưới Rotor Rain Bird 7005 (sân golf)", category: "SPRINKLER", brand: "Rain Bird", baseUom: "cái", cost: 410_000, price: 650_000, supplierIdx: 0, min: 30, max: 400, specs: "Áp 3.5–7 bar · Bán kính 15–24m" },
    { sku: "RB-PGV-101", name: "Van điện từ Rain Bird PGV-101 1\" 24V", category: "VALVE", brand: "Rain Bird", baseUom: "cái", cost: 315_000, price: 520_000, supplierIdx: 0, min: 50, max: 500, serial: true, specs: "DN25 · 24VAC · 0.7–10 bar" },
    { sku: "RB-PGV-201", name: "Van điện từ Rain Bird PGV-201 2\" 24V", category: "VALVE", brand: "Rain Bird", baseUom: "cái", cost: 690_000, price: 1_120_000, supplierIdx: 0, min: 20, max: 250, serial: true, specs: "DN50 · 24VAC" },
    { sku: "RB-LNK-WIFI", name: "Bộ điều khiển Rain Bird LNK WiFi Module", category: "CONTROLLER", brand: "Rain Bird", baseUom: "bộ", cost: 1_950_000, price: 3_100_000, supplierIdx: 0, min: 10, max: 100, serial: true, specs: "LNK-APP · điều khiển qua điện thoại" },
    { sku: "RB-ESP-TM2-12", name: "Bộ điều khiển Rain Bird ESP-TM2 12 Zone", category: "CONTROLLER", brand: "Rain Bird", baseUom: "bộ", cost: 4_200_000, price: 6_850_000, supplierIdx: 0, min: 5, max: 60, serial: true, specs: "12 zone · 24VAC · mở rộng tới 22 zone" },
    { sku: "RB-ESP-ME3", name: "Module mở rộng Rain Bird ESP-ME3 3 Zone", category: "CONTROLLER", brand: "Rain Bird", baseUom: "bộ", cost: 1_180_000, price: 1_890_000, supplierIdx: 0, min: 10, max: 80, serial: true },
    { sku: "RB-YS-130", name: "Bộ lọc đĩa Rain Bird YS-130 mesh", category: "FILTER", brand: "Rain Bird", baseUom: "bộ", cost: 3_800_000, price: 5_900_000, supplierIdx: 0, min: 5, max: 50, serial: true, specs: "2\" · 130 micron · 12 m³/h" },
    { sku: "RB-PR-40", name: "Van giữ áp Rain Bird PR-40 1\"", category: "VALVE", brand: "Rain Bird", baseUom: "cái", cost: 540_000, price: 860_000, supplierIdx: 0, min: 20, max: 200 },
    // Hunter
    { sku: "HT-MP-3000", name: "Đầu tưới Hunter MP Rotator 3000", category: "SPRINKLER", brand: "Hunter", baseUom: "cái", cost: 145_000, price: 235_000, supplierIdx: 1, min: 200, max: 2500, specs: "Bán kính 5.5–9.1m · tiết kiệm nước 30%" },
    { sku: "HT-PGV-101", name: "Van Hunter PGV-101 1\"", category: "VALVE", brand: "Hunter", baseUom: "cái", cost: 298_000, price: 480_000, supplierIdx: 1, min: 40, max: 400, serial: true },
    { sku: "HT-HCC-1201", name: "Bộ điều khiển Hunter HCC 1201 12 Zone", category: "CONTROLLER", brand: "Hunter", baseUom: "bộ", cost: 3_950_000, price: 6_200_000, supplierIdx: 1, min: 5, max: 50, serial: true },
    { sku: "HT-RAIN-CLIK", name: "Cảm biến mưa Hunter Rain-Clik", category: "CONTROLLER", brand: "Hunter", baseUom: "bộ", cost: 690_000, price: 1_150_000, supplierIdx: 1, min: 10, max: 100, serial: true },
    { sku: "HT-HR-121", name: "Đầu tưới Hunter HR-121 Rotor", category: "SPRINKLER", brand: "Hunter", baseUom: "cái", cost: 220_000, price: 355_000, supplierIdx: 1, min: 60, max: 600 },
    // Netafim / Azud
    { sku: "NT-TYPHON-25", name: "Dây nhỏ giọt Netafim Typhoon Ø25mm", category: "DRIP", brand: "Netafim", baseUom: "m", cost: 8_500, price: 14_000, supplierIdx: 2, min: 2000, max: 20000, pack: { name: "Cuộn 200m", factor: 200 }, specs: "Áp 0.8–3.5 bar · chống tắc" },
    { sku: "NT-ARIES-2L", name: "Béc nhỏ giọt Netafim Aries 2L/h", category: "DRIP", brand: "Netafim", baseUom: "cái", cost: 3_200, price: 5_500, supplierIdx: 2, min: 5000, max: 50000 },
    { sku: "NT-FILT-130", name: "Lọc đĩa Netafim 130 micron 2\"", category: "FILTER", brand: "Netafim", baseUom: "bộ", cost: 4_100_000, price: 6_500_000, supplierIdx: 2, min: 4, max: 40, serial: true },
    { sku: "AZ-HELIX-120", name: "Bộ lọc Azud Helix 120 mesh 2\"", category: "FILTER", brand: "Azud", baseUom: "bộ", cost: 5_300_000, price: 8_200_000, supplierIdx: 3, min: 4, max: 40, serial: true },
    { sku: "AZ-DRIP-16", name: "Ống nhỏ giọt Azud Ø16mm", category: "DRIP", brand: "Azud", baseUom: "m", cost: 6_200, price: 10_500, supplierIdx: 3, min: 2000, max: 20000, pack: { name: "Cuộn 200m", factor: 200 } },
    // Máy bơm & điện
    { sku: "TP-BOM-2HP", name: "Máy bơm ly tâm Tiền Phong 2HP", category: "PUMP", brand: "Tiền Phong", baseUom: "bộ", cost: 6_800_000, price: 10_500_000, supplierIdx: 4, min: 3, max: 30, serial: true, specs: "Q 18 m³/h · H 32m · 220V" },
    { sku: "TP-BOM-5HP", name: "Máy bơm ly tâm Tiền Phong 5HP", category: "PUMP", brand: "Tiền Phong", baseUom: "bộ", cost: 14_500_000, price: 22_000_000, supplierIdx: 4, min: 2, max: 20, serial: true, specs: "Q 42 m³/h · H 40m · 380V" },
    { sku: "TP-BIEN-TAN-5", name: "Biến tần Tiền Phong 5.5kW", category: "PUMP", brand: "Tiền Phong", baseUom: "bộ", cost: 7_900_000, price: 12_400_000, supplierIdx: 4, min: 2, max: 25, serial: true },
    { sku: "TP-CTRL-12", name: "Tủ điều khiển 12 zone tiêu chuẩn", category: "ELECTRICAL", brand: "ERPIRR", baseUom: "bộ", cost: 8_500_000, price: 13_800_000, supplierIdx: 6, min: 3, max: 30, serial: true, specs: "380V/220V · CB · contactor · ESP-TM2" },
    { sku: "PUMP-JET-1HP", name: "Máy bơm tăng áp 1HP", category: "PUMP", brand: "Pedrollo", baseUom: "bộ", cost: 3_200_000, price: 5_100_000, supplierIdx: 7, min: 5, max: 50, serial: true },
    // Ống & phụ kiện
    { sku: "PIPE-HDPE-63", name: "Ống HDPE Ø63 PN10", category: "PIPE", brand: "Tiền Phong", baseUom: "m", cost: 18_500, price: 29_000, supplierIdx: 5, min: 3000, max: 30000, pack: { name: "Cuộn 100m", factor: 100 }, specs: "PE100 · PN10" },
    { sku: "PIPE-HDPE-90", name: "Ống HDPE Ø90 PN10", category: "PIPE", brand: "Tiền Phong", baseUom: "m", cost: 36_000, price: 55_000, supplierIdx: 5, min: 1500, max: 15000, pack: { name: "Cuộn 100m", factor: 100 } },
    { sku: "PIPE-PVC-110", name: "Ống uPVC Ø110 PN10", category: "PIPE", brand: "Sài Gòn Pipe", baseUom: "cây", cost: 285_000, price: 420_000, supplierIdx: 5, min: 100, max: 1000, specs: "Cây 4m" },
    { sku: "FIT-ELB-63", name: "Cút nối HDPE Ø63", category: "FITTING", brand: "Sài Gòn Pipe", baseUom: "cái", cost: 26_000, price: 45_000, supplierIdx: 5, min: 200, max: 3000 },
    { sku: "FIT-TEE-63", name: "Tê nối HDPE Ø63", category: "FITTING", brand: "Sài Gòn Pipe", baseUom: "cái", cost: 34_000, price: 58_000, supplierIdx: 5, min: 200, max: 3000 },
    { sku: "FIT-VALVE-63", name: "Van bi HDPE Ø63", category: "VALVE", brand: "Sài Gòn Pipe", baseUom: "cái", cost: 185_000, price: 310_000, supplierIdx: 5, min: 50, max: 600 },
    { sku: "FIT-UNION-63", name: "Mối nối ren Ø63", category: "FITTING", brand: "Sài Gòn Pipe", baseUom: "cái", cost: 42_000, price: 72_000, supplierIdx: 5, min: 150, max: 2000 },
    { sku: "BOX-VALVE-6", name: "Hộp van điện từ 6 Zone", category: "VALVE", brand: "ERPIRR", baseUom: "bộ", cost: 640_000, price: 1_050_000, supplierIdx: 7, min: 20, max: 250 },
    { sku: "WIRE-2C-15", name: "Dây tín hiệu 2×1.5mm", category: "ELECTRICAL", brand: "Cadivi", baseUom: "m", cost: 4_200, price: 7_200, supplierIdx: 6, min: 3000, max: 30000, pack: { name: "Cuộn 100m", factor: 100 } },
    { sku: "CABLE-3C-25", name: "Dây nguồn 3×2.5mm", category: "ELECTRICAL", brand: "Cadivi", baseUom: "m", cost: 9_800, price: 15_500, supplierIdx: 6, min: 1500, max: 15000, pack: { name: "Cuộn 100m", factor: 100 } },
    { sku: "SENSOR-FLOW-2", name: "Đồng hồ lưu lượng nước 2\"", category: "CONTROLLER", brand: "Hunter", baseUom: "bộ", cost: 1_450_000, price: 2_350_000, supplierIdx: 6, min: 5, max: 60, serial: true },
    { sku: "SENSOR-PRESS", name: "Cảm biến áp suất 0–10 bar", category: "CONTROLLER", brand: "Rain Bird", baseUom: "bộ", cost: 890_000, price: 1_450_000, supplierIdx: 6, min: 5, max: 60, serial: true },
    { sku: "TANK-5000", name: "Bể nước composite 5.000L", category: "FITTING", brand: "Đại Thành", baseUom: "bộ", cost: 8_900_000, price: 13_500_000, supplierIdx: 7, min: 2, max: 20, serial: true },
    { sku: "FERT-VENTURI", name: "Bộ châm phân Venturi 1\"", category: "FERTIGATION", brand: "Azud", baseUom: "bộ", cost: 1_250_000, price: 2_050_000, supplierIdx: 3, min: 8, max: 80 },
    { sku: "FERT-DOSER", name: "Bơm định lượng châm phân 20L/h", category: "FERTIGATION", brand: "Netafim", baseUom: "bộ", cost: 4_600_000, price: 7_400_000, supplierIdx: 2, min: 3, max: 30, serial: true },
    // KIT / Combo
    { sku: "KIT-SPRAY-ZONE", name: "Bộ Kit Zone tưới Spray 500m²", category: "SPRINKLER", brand: "ERPIRR", baseUom: "bộ", cost: 0, price: 0, supplierIdx: 7, min: 5, max: 60, kit: [["RB-1804-SAM", 24], ["RB-PGV-101", 1], ["PIPE-HDPE-63", 85], ["FIT-ELB-63", 4], ["WIRE-2C-15", 90], ["BOX-VALVE-6", 1]] },
    { sku: "KIT-DRIP-ZONE", name: "Bộ Kit Zone tưới nhỏ giọt 1 ha", category: "DRIP", brand: "ERPIRR", baseUom: "bộ", cost: 0, price: 0, supplierIdx: 7, min: 3, max: 40, kit: [["NT-TYPHON-25", 900], ["NT-ARIES-2L", 1800], ["PIPE-HDPE-63", 110], ["RB-PGV-201", 1], ["AZ-HELIX-120", 1]] },
    { sku: "KIT-PUMP-STATION", name: "Bộ Kit Trạm bơm & lọc trung tâm", category: "PUMP", brand: "ERPIRR", baseUom: "bộ", cost: 0, price: 0, supplierIdx: 7, min: 2, max: 25, kit: [["TP-BOM-5HP", 1], ["TP-BIEN-TAN-5", 1], ["RB-YS-130", 1], ["TP-CTRL-12", 1], ["SENSOR-FLOW-2", 1], ["FIT-VALVE-63", 3]] },
  ];
  const itemBySku = new Map<string, { id: string; def: ItemDef }>();
  for (let i = 0; i < itemDefs.length; i++) {
    const def = itemDefs[i];
    const id = `itm${String(i + 1).padStart(3, "0")}`;
    const compCost = def.kit
      ? def.kit.reduce((s, [sku, qty]) => s + (itemBySku.get(sku)?.def.cost ?? 0) * qty, 0)
      : 0;
    const compPrice = def.kit
      ? def.kit.reduce((s, [sku, qty]) => s + (itemBySku.get(sku)?.def.price ?? 0) * qty, 0)
      : 0;
    const cost = def.kit ? Math.round(compCost * 0.92) : def.cost;
    const price = def.kit ? Math.round(compPrice * 1.05) : def.price;
    await prisma.item.create({
      data: {
        id, sku: def.sku, name: def.name, itemType: def.kit ? "KIT" : "PRODUCT",
        category: def.category, brand: def.brand, baseUom: def.baseUom,
        standardCost: cost, listPrice: price, minStock: def.min, maxStock: def.max,
        trackSerial: Boolean(def.serial), partNumber: `${def.brand.slice(0, 2).toUpperCase()}-${def.sku}`,
        specsJson: def.specs ? JSON.stringify({ description: def.specs, brand: def.brand }) : null,
      },
    });
    if (def.pack) {
      await prisma.itemUomConversion.create({
        data: { itemId: id, uomName: def.pack.name, factorToBase: def.pack.factor, isDefaultPurchase: true },
      });
    }
    if (def.kit) {
      for (const [sku, qty] of def.kit) {
        const comp = itemBySku.get(sku);
        if (comp) {
          await prisma.itemKitComponent.create({
            data: { kitItemId: id, componentItemId: comp.id, quantityPerKit: qty, uom: comp.def.baseUom },
          });
        }
      }
    }
    itemBySku.set(def.sku, { id, def });
  }
  // Vật tư tương đương
  await prisma.itemSubstitute.createMany({
    data: [
      { itemId: itemBySku.get("RB-1804-SAM")!.id, substituteItemId: itemBySku.get("HT-MP-3000")!.id, equivalenceNote: "Cùng bán kính 4–6m, đổi nhà cung cấp khi hết hàng" },
      { itemId: itemBySku.get("RB-PGV-101")!.id, substituteItemId: itemBySku.get("HT-PGV-101")!.id, equivalenceNote: "Van DN25 24VAC tương đương" },
      { itemId: itemBySku.get("RB-YS-130")!.id, substituteItemId: itemBySku.get("AZ-HELIX-120")!.id, equivalenceNote: "Lọc đĩa 2\" 120–130 mesh" },
    ],
  });
  const items = Array.from(itemBySku.values());
  const productItems = items.filter((it) => it.def.itemType === "PRODUCT");

  // Tồn kho mở đầu
  for (const wh of warehouses) {
    for (const { id, def } of productItems) {
      const onHand = Math.round(def.min * between(3.5, 8));
      await prisma.stockBalance.create({
        data: {
          warehouseId: wh.id, itemId: id, projectId: null,
          onHandBaseQty: onHand, reservedBaseQty: rnd() < 0.15 ? Math.round(onHand * 0.1) : 0,
        },
      });
    }
  }
  // Sổ serial mẫu cho thiết bị trong kho
  let serialNo = 1;
  for (const { id, def } of items.filter((x) => x.def.serial)) {
    for (let k = 0; k < 4; k++) {
      await prisma.itemSerial.create({
        data: {
          itemId: id, serialNo: `${def.sku}-SN${String(serialNo++).padStart(5, "0")}`,
          warehouseId: pick(warehouses).id, status: "IN_STOCK",
        },
      });
    }
  }

  // Thư viện công tác, mục chi, nội dung chi
  const workItems = [
    ["WT-01", "Đào rãnh trục chính", "m", 65_000], ["WT-02", "Rải ống HDPE Ø63", "m", 28_000],
    ["WT-03", "Rải ống HDPE Ø90", "m", 42_000], ["WT-04", "Lắp đầu tưới Spray/Rotor", "điểm", 35_000],
    ["WT-05", "Lắp van điện từ & hộp van", "bộ", 180_000], ["WT-06", "Đi dây tín hiệu & dây nguồn", "m", 12_000],
    ["WT-07", "Lắp đặt trạm bơm & bộ lọc", "bộ", 2_800_000], ["WT-08", "Lắp đặt tủ điều khiển", "bộ", 1_500_000],
    ["WT-09", "Thử áp đường ống & nghiệm thu ngầm", "zone", 850_000], ["WT-10", "Chạy thử & căn chỉnh độ phủ", "zone", 1_200_000],
    ["WT-11", "Lắp dây nhỏ giọt & béc", "m", 9_000], ["WT-12", "Châm phân & cân chỉnh lưu lượng", "ha", 3_500_000],
  ];
  await prisma.workItemCatalog.createMany({
    data: workItems.map(([code, name, uom, rate]) => ({ id: code, code, name, uom, defaultPieceRate: Number(rate), normManHours: 1 })),
  });
  const catParent = await prisma.cashCategory.create({ data: { code: "FIELD", name: "Chi phí hiện trường", roleScope: "FIELD", sortOrder: 1 } });
  const catChildren = [
    ["FUEL", "Xăng xe / Vận chuyển"], ["MEAL", "Ăn uống công trình"], ["PARKING", "Gửi xe / lưu thông"],
    ["MAT", "Mua vặt vật tư"], ["OT", "Phụ cấp tăng ca"], ["LODGING", "Lưu trú đi tỉnh"],
  ];
  for (const [code, name] of catChildren) {
    await prisma.cashCategory.create({ data: { code, name, parentId: catParent.id, roleScope: "FIELD", defaultLimit: 2_000_000 } });
  }
  const categoryIds = await prisma.cashCategory.findMany({ where: { parentId: catParent.id }, select: { id: true, code: true } });
  await prisma.expenseContentTemplate.createMany({
    data: [
      { name: "Xăng xe đi công trình", normalizedName: "xang xe di cong trinh", categoryId: categoryIds[0].id, defaultAmount: 250_000 },
      { name: "Cơm trưa đoàn thi công", normalizedName: "com trua doan thi cong", categoryId: categoryIds[1].id, defaultAmount: 450_000 },
      { name: "Mua vặt phụ kiện ống", normalizedName: "mua vat phu kien ong", categoryId: categoryIds[3].id, defaultAmount: 600_000 },
      { name: "Thuê xe cẩu bơm", normalizedName: "thue xe cau bom", categoryId: categoryIds[0].id, defaultAmount: 1_500_000 },
    ],
  });

  const subcontractors = [
    ["SUB-01", "Đội Đào Rãnh Trục Chính A", "EXCAVATION"],
    ["SUB-02", "Đội Lắp Ống & Hàn Nhiệt B", "PIPING"],
    ["SUB-03", "Đội Điện & Trạm Bơm C", "ELECTRICAL_PUMP"],
    ["SUB-04", "Đội Tưới Nhỏ Giọt D", "PIPING"],
    ["SUB-05", "Đội Hoàn Thiện Cảnh Quan E", "EXCAVATION"],
  ];
  await prisma.subcontractor.createMany({
    data: subcontractors.map(([code, name, specialty], i) => ({
      id: `sub${i + 1}`, code, name, specialty,
      phone: `090${String(3000000 + i * 123456)}`, bankAccount: `0021${String(100000000 + i)}`,
    })),
  });

  // ------------------------------------------------------------------
  // 3. 30 DỰ ÁN + KHẢO SÁT + ZONE + BOQ + HỢP ĐỒNG + NGÂN SÁCH + WBS
  // ------------------------------------------------------------------
  const projectNames = [
    "Biệt thự Vinhomes Riverside — Khu A", "Resort Hòa Bình Lakeside — Pha 2", "Trang trại Sầu Riêng Đắk Lắk 12ha",
    "Công viên Sài Gòn Xanh — Zone Bắc", "Trang trại Thanh Long Bình Thuận 8ha", "Resort Phú Quốc Sunset Bay",
    "Biệt thự Đô Thị Sài Gòn — Zone Vườn", "Nông trại Cà Phê Đức Trọng 15ha", "Công viên Cảnh quan Đà Nẵng Bán Đảo",
    "Trang trại Rau Công Nghệ Cao Bình Dương", "Biệt thự Tây Hồ Hà Nội — Vườn Nhật", "Khu Nghỉ Dưỡng Hòa Bình Valley",
    "Vườn Ươm Cây Giống Long An", "Trang trại Bưởi Đồng Nai 10ha", "Sân Golf Đà Nẵng — Fairway 7–12",
    "Trường Quốc Tế Việt Úc — Sân Cỏ", "Khu Cảnh Quan Vinhomes Central Park", "Trang trại Xoài Cát Hòa Lộc",
    "Biệt thự Bán Đảo Sala — Vườn Tropics", "Khu Công Nghiệp VSIP II — Cây Xanh", "Resort Hội An Riverside",
    "Nông trại Dâu Tây Đà Lạt 5ha", "Công viên Hải Phòng Trung Tâm", "Trang trại Chè Thái Nguyên 9ha",
    "Biệt thự Nghệ An Đại Lộ Vinh", "Khu Biệt Thự Phú Mỹ Hưng — Cluster 3", "Trang trại Sầu Riêng Gia Lai 20ha",
    "Khách sạn 5 Sao Cần Thơ — Mái Vườn", "Vườn Hoa Đà Lạt Smart Greenhouse", "Khu Đô Thị Ecopark — Công Viên Hồ",
  ];
  const statuses = [
    ...Array(3).fill("QUOTING"), ...Array(2).fill("SURVEYING"), ...Array(3).fill("SIGNED"),
    ...Array(15).fill("EXECUTING"), ...Array(3).fill("COMMISSIONING"),
    ...Array(2).fill("HANDED_OVER"), ...Array(2).fill("WARRANTY"),
  ];
  const projectIds: string[] = [];

  for (let p = 0; p < 30; p++) {
    const idx = String(p + 1).padStart(2, "0");
    const id = `prj${idx}`;
    projectIds.push(id);
    const isAgri = p % 3 === 2 || p % 5 === 0;
    const segment = isAgri ? "AGRICULTURE" : "LANDSCAPE";
    const prov = provinces[p % provinces.length];
    const comm = communes.find((c) => c.provinceCode === prov.code)!;
    const status = statuses[p];
    const pms = users.filter((u) => u.role === "PM_SITE");
    const designers = users.filter((u) => u.role === "DESIGN");
    const pm = pms[p % pms.length];
    const designer = designers[p % designers.length];
    await prisma.project.create({
      data: {
        id, code: `DEMO-26-${String(p + 1).padStart(3, "0")}`, name: projectNames[p],
        customerId: customers[p % customers.length].id,
        segment, status,
        siteAddress: comm.name, provinceCode: prov.code, communeCode: comm.code,
        addressDetail: `Khu ${idx}, ${comm.name}, ${prov.name}`,
        lat: round(10 + p * 0.85, 5), lng: round(105 + p * 0.25, 5), siteRadiusM: 500,
        totalAreaM2: isAgri ? Math.round(between(30_000, 200_000)) : Math.round(between(500, 12_000)),
        pmName: pm.name, designEngineerName: designer.name,
        startDate: daysAgo(120 - p * 2), targetEndDate: new Date(Date.UTC(YEAR, 11, 30) + (p % 4 + 1) * 20 * 86400000),
      },
    });
    // Phân công thành viên dự án (kỹ sư)
    const assignedEngineers = [pm, designer, ...users.filter((u) => u.role === "PM_SITE" || u.role === "OM_TECH").slice((p % 3), (p % 3) + 2)];
    for (const eng of Array.from(new Map(assignedEngineers.map((e) => [e.id, e])).values())) {
      await prisma.projectMember.create({
        data: { projectId: id, userId: eng.id, roleInProject: eng.id === pm.id ? "PM" : eng.role === "OM_TECH" ? "MEMBER" : "MEMBER", addedBy: "u_ceo" },
      });
    }
    if (p % 4 === 0) {
      await prisma.comment.create({
        data: { projectId: id, authorId: pm.id, body: `Đã khảo sát mặt bằng ${comm.name}, chờ TVGS duyệt bản vẽ Zone & BOQ.` },
      });
    }

    // Khảo sát 2 mẫu
    if (p >= 3) {
      await prisma.siteSurvey.create({
        data: {
          projectId: id, surveyNo: docNo("SUR"), surveyDate: daysAgo(150 - p * 2),
          surveyTemplate: segment,
          waterSource: pick(["CITY", "WELL", "POND", "TANK"]),
          staticPressureBar: round(between(1.8, 4.2), 1),
          flowAvailableM3h: round(between(4, 35), 1),
          powerSupply: p % 5 === 0 ? "3P_380V" : "1P_220V",
          cropOrLandscape: isAgri ? "Sầu riêng / cà phê / thanh long" : "Thảm cỏ, cây bụi, cây cảnh",
          greenAreaM2: isAgri ? 0 : Math.round(between(400, 6000)),
          hasLandscapeDrawing: !isAgri,
          controllerLocation: "Phòng kỹ thuật cạnh trạm bơm",
          tankLocation: "Bể ngầm 20m³",
          aestheticRequirement: isAgri ? null : "Ống âm đất, đầu tưới chống phá hoại",
          slopeDescription: isAgri ? "Độ dốc nhẹ 3–5%" : null,
          waterQuality: isAgri ? "Nước giếng khoan, cần lọc cát" : null,
          filtrationRequirement: isAgri ? "Lọc đĩa 120 mesh + lọc cát" : null,
          cropType: isAgri ? "Sầu riêng / Thanh long" : null,
          rowSpacingM: isAgri ? round(between(4, 8), 1) : 0,
          plantSpacingM: isAgri ? round(between(2, 4), 1) : 0,
          fertigationNeed: isAgri,
          notes: "Khảo sát thực tế cùng TVGS, đủ điều kiện thiết kế BOQ.",
        },
      });
    }

    // Zone
    const zoneCount = zoneCountOf(p);
    const zoneIds: string[] = [];
    for (let z = 0; z < zoneCount; z++) {
      const zid = `zn${idx}_${z + 1}`;
      zoneIds.push(zid);
      await prisma.irrigationZone.create({
        data: {
          id: zid, projectId: id, zoneCode: `Z${String(z + 1).padStart(2, "0")}`,
          zoneName: isAgri ? `Lô ${String.fromCharCode(65 + z)}` : `Zone ${z + 1} — ${pick(["Thảm cỏ trước", "Vườn sau", "Sảnh chính", "Cảnh quan hồ"])}`,
          areaM2: isAgri ? Math.round(between(10_000, 60_000)) : Math.round(between(200, 2500)),
          emitterType: isAgri ? "DRIP_LINE" : pick(["SPRAY", "ROTOR", "MICRO_SPRINKLER"]),
          designFlowM3h: round(between(2.5, 18), 1),
          workingPressureBar: round(between(2.2, 3.6), 1),
          valveSize: pick(['1"', '2"', '63mm']), controllerStationNo: z + 1,
          scheduleNote: "05:30 & 17:30, 12 phút/lần",
        },
      });
    }

    // BOQ (6 hạng mục, 10–14 dòng)
    if (p >= 3) {
      const versionNo = p % 7 === 0 ? 2 : 1;
      for (let v = 1; v <= versionNo; v++) {
        const boqId = `boq${idx}_v${v}`;
        // Tạo bản BOQ trước để khóa ngoại của section/line hợp lệ, sau đó cập nhật tổng tiền
        await prisma.boqVersion.create({
          data: {
            id: boqId, projectId: id, versionNo: v,
            title: v === 1 ? "BOQ Thiết kế chuẩn" : "BOQ Điều chỉnh sau khảo sát bổ sung",
            status: "DRAFT",
          },
        });
        const sectionDefs = [
          ["01", "Trạm bơm & Lọc trung tâm"], ["02", "Châm phân / Định lượng"],
          ["03", "Đường ống trục & Van khóa"], ["04", "Hệ thống các Zone tưới"],
          ["05", "Điều khiển, dây tín hiệu & Cảm biến"], ["06", "Vật tư phụ & Nhân công lắp đặt"],
        ];
        const sectionIds: string[] = [];
        for (const [code, title] of sectionDefs) {
          const sid = `${boqId}_s${code}`;
          sectionIds.push(sid);
          await prisma.boqSection.create({ data: { id: sid, boqVersionId: boqId, sortOrder: Number(code), sectionCode: code, title } });
        }
        const picks = [
          ["KIT-PUMP-STATION", 1, 0, 3], ["TP-CTRL-12", 1, 4, 2], ["FERT-VENTURI", 1, 1, 3],
          ["PIPE-HDPE-63", isAgri ? 900 : 420, 2, 5], ["PIPE-HDPE-90", isAgri ? 320 : 140, 2, 5],
          ["RB-PGV-101", zoneCount, 3, 2], ["FIT-ELB-63", 12, 3, 3], ["FIT-TEE-63", zoneCount * 3, 3, 3],
          isAgri ? ["NT-TYPHON-25", 1800, 3, 4] : ["RB-1804-SAM", zoneCount * 60, 3, 3],
          isAgri ? ["NT-ARIES-2L", 3600, 3, 2] : ["HT-MP-3000", zoneCount * 35, 3, 3],
          ["KIT-SPRAY-ZONE", 0, 3, 2], ["WIRE-2C-15", 450, 4, 4], ["CABLE-3C-25", 120, 4, 4],
          ["RB-LNK-WIFI", 1, 4, 2], ["SENSOR-FLOW-2", 1, 4, 2], ["FIT-VALVE-63", 4, 2, 3],
        ] as Array<[string, number, number, number]>;
        let totalCost = 0;
        let totalSell = 0;
        const vFactor = v === 2 ? 1.06 : 1;
        for (let li = 0; li < picks.length; li++) {
          const [sku, baseQty, secIdx, waste] = picks[li];
          if (baseQty === 0) continue;
          const it = itemBySku.get(sku)!;
          const qty = Math.round(baseQty * (0.7 + (p % 5) * 0.15) * (v === 2 && li % 3 === 0 ? 1.08 : 1));
          const effective = round(qty * (1 + waste / 100), 2);
          const unitCost = Math.round(it.def.cost * vFactor);
          const unitSell = Math.round(it.def.price * vFactor);
          const lineCost = round(effective * unitCost);
          const lineTotal = round(effective * unitSell);
          totalCost += lineCost;
          totalSell += lineTotal;
          await prisma.boqLine.create({
            data: {
              id: `bol${idx}_v${v}_${li}`, boqVersionId: boqId, sectionId: sectionIds[secIdx],
              zoneId: secIdx === 3 ? zoneIds[li % zoneIds.length] : null,
              itemId: it.id, qty, uom: it.def.baseUom, wastagePct: waste, effectiveQty: effective,
              unitCost, unitSellPrice: unitSell, lineCost, lineTotal,
            },
          });
        }
        const vatAmount = Math.round(totalSell * 0.08);
        const marginPct = totalSell > 0 ? round(((totalSell - totalCost) / totalSell) * 100, 1) : 0;
        await prisma.boqVersion.update({
          where: { id: boqId },
          data: {
            status: v === versionNo ? (p % 7 === 0 && v === 2 ? "SUBMITTED" : "APPROVED") : "SUPERSEDED",
            totalCost, totalSellBeforeTax: totalSell, vatRate: 0.08, vatAmount,
            totalSellAfterTax: totalSell + vatAmount, marginPercent: marginPct,
            approvedBy: v === versionNo && (p % 7 !== 0 || v === 1) ? "Cao Hưởng (CEO)" : null,
            approvedAt: daysAgo(100 - p * 2),
          },
        });
      }
    }

    // Hợp đồng, ngân sách, WBS, mốc thanh toán, VO
    const activeBoq = p >= 3 ? `boq${idx}_v${p % 7 === 0 ? 1 : (p % 7 === 0 ? 1 : 1)}` : null;
    if (p >= 6) {
      const contractId = `ctr${idx}`;
      const boq = activeBoq ? await prisma.boqVersion.findUnique({ where: { id: activeBoq } }) : null;
      const originalValue = boq?.totalSellAfterTax ?? Math.round(between(120_000_000, 950_000_000));
      const contractDate = daysAgo(90 - p);
      await prisma.contract.create({
        data: {
          id: contractId, contractNo: docNo("HD"), projectId: id, approvedBoqVersionId: activeBoq,
          signedDate: contractDate, originalValue, currentValue: originalValue,
          retentionPct: 0.05, warrantyMonths: 12, status: "ACTIVE",
        },
      });
      const budgetBase = (boq?.totalCost ?? originalValue * 0.72);
      const split: Array<[string, number]> = [
        ["MATERIAL", 0.46], ["INTERNAL_LABOR", 0.11], ["CASUAL_LABOR", 0.14],
        ["SUBCONTRACT", 0.15], ["EQUIPMENT_RENTAL", 0.08], ["SITE_OVERHEAD", 0.06],
      ];
      for (const [category, pct] of split) {
        const amt = Math.round(budgetBase * pct);
        await prisma.projectBudget.create({
          data: { projectId: id, costCategory: category, baselineAmount: amt, voAdjustedAmount: 0, currentCapAmount: amt },
        });
      }
      if (p % 9 === 0) {
        const voSell = Math.round(originalValue * 0.07);
        await prisma.variationOrder.create({
          data: {
            voNo: docNo("VO"), contractId, projectId: id, reason: "CLIENT_CHANGE",
            description: "Bổ sung thêm 2 Zone tưới & nâng cấp bộ điều khiển LNK WiFi",
            status: "APPROVED", costDelta: Math.round(voSell * 0.72), sellDelta: voSell,
            daysExtension: 5, approvedAt: daysAgo(45),
            lines: {
              create: [{
                action: "ADD", itemId: itemBySku.get("RB-LNK-WIFI")!.id, qtyDelta: 1,
                uom: "bộ", unitCost: 1_950_000, unitSellPrice: 3_100_000,
              }],
            },
          },
        });
        await prisma.contract.update({ where: { id: contractId }, data: { currentValue: originalValue + voSell } });
      }
      const milestones = [
        ["Tạm ứng ký hợp đồng", 30, "ON_SIGN", p % 4 === 0 ? "PAID" : "READY"],
        ["Nghiệm thu phần ngầm & thử áp", 40, "ON_PRESSURE_TEST", p % 3 === 0 ? "PAID" : "PENDING"],
        ["Bàn giao chạy thử", 25, "ON_HANDOVER", ["HANDED_OVER", "WARRANTY"].includes(status) ? "PAID" : "PENDING"],
        ["Hoàn trả bảo hành sau 12 tháng", 5, "AFTER_WARRANTY", "PENDING"],
      ] as const;
      for (let mi = 0; mi < milestones.length; mi++) {
        const [name, pct, trigger, mStatus] = milestones[mi];
        const mid = `ms${idx}_${mi + 1}`;
        const amount = Math.round(originalValue * pct / 100);
        await prisma.paymentMilestone.create({
          data: {
            id: mid, contractId, sequenceNo: mi + 1, milestoneName: name,
            percentage: pct, amount, triggerCondition: trigger,
            dueDate: new Date(contractDate.getTime() + (mi + 1) * 30 * 86400000),
            status: mStatus,
          },
        });
        if (mStatus === "PAID") {
          const retention = Math.round(amount * 0.05);
          const net = amount - retention;
          const ipcId = `ipc${idx}_${mi + 1}`;
          await prisma.invoiceIpc.create({
            data: {
              id: ipcId, ipcNo: docNo("IPC"), projectId: id, contractId, milestoneId: mid,
              grossAmount: amount, retentionDeducted: retention, previousBilledAmount: 0,
              netPayableAmount: net, status: "PAID", dueDate: daysAgo(20 - mi * 10),
            },
          });
          await prisma.payment.create({
            data: {
              paymentNo: docNo("PT"), direction: "INBOUND_AR", projectId: id,
              targetType: "CUSTOMER", targetName: customers[p % customers.length].name,
              referenceDocNo: `IPC-${YEAR}-${String(seq.get("IPC") ?? 0).padStart(5, "0")}`,
              amount: net, paymentDate: daysAgo(18 - mi * 10),
              notes: `Thu mốc ${name}, giữ bảo hành ${retention.toLocaleString("vi-VN")} đ`,
            },
          });
        }
      }
    }

    // WBS 6 giai đoạn
    const phaseProgress = status === "EXECUTING" ? [100, 85, 60, 35, 20, 0] : status === "COMMISSIONING" ? [100, 100, 100, 100, 85, 60] : ["HANDED_OVER", "WARRANTY"].includes(status) ? [100, 100, 100, 100, 100, 100] : [0, 0, 0, 0, 0, 0];
    const phases = [
      ["P1_PREP", "1. Tập kết vật tư & Định vị tuyến ống/đầu tưới", "m"],
      ["P2_MAIN_PUMP", "2. Đào rãnh, lắp ống trục chính & Trạm bơm/lọc", "m"],
      ["P3_LATERAL_VALVE", "3. Lắp ống nhánh, hộp van điện từ & đi dây tín hiệu", "m"],
      ["P4_PRESSURE_TEST", "4. Thử áp & Nghiệm thu phần ngầm (trước lấp đất)", "zone"],
      ["P5_EMITTER_CTRL", "5. Lắp đầu tưới/dây nhỏ giọt & đấu nối tủ điều khiển", "điểm"],
      ["P6_COMMISSION", "6. Chạy thử, căn chỉnh & Bàn giao", "zone"],
    ];
    for (let w = 0; w < phases.length; w++) {
      const [code, title, uom] = phases[w];
      const target = w === 3 || w === 5 ? zoneCount : Math.round(between(300, 1500));
      const pct = phaseProgress[w];
      await prisma.projectTask.create({
        data: {
          id: `tsk${idx}_${w + 1}`, projectId: id, zoneId: zoneIds[w % zoneIds.length],
          phaseCode: code, title, targetQty: target, completedQty: round(target * pct / 100),
          uom, progressPct: pct, status: pct >= 100 ? "DONE" : pct > 0 ? "IN_PROGRESS" : "NOT_STARTED",
          plannedStart: daysAgo(85 - p), plannedEnd: daysAgo(20 - p),
        },
      });
    }
    // Kế hoạch giao việc
    if (p >= 6) {
      for (let a = 0; a < 3; a++) {
        await prisma.workAssignment.create({
          data: {
            projectId: id, taskId: `tsk${idx}_${a + 2}`, zoneId: zoneIds[a % zoneIds.length],
            assignedTo: a === 0 ? `Tổ ${pick(subcontractors)[1]}` : `Tổ thợ ${pm.name}`,
            workDate: daysAgo(12 - a * 3), endDate: daysAgo(6 - a * 3),
            targetQty: Math.round(between(60, 240)), uom: "m",
            status: a === 0 ? "DONE" : a === 1 ? "IN_PROGRESS" : "PLANNED",
            note: "Giao theo kế hoạch tuần, đối chiếu sản lượng qua DSR",
            createdBy: pm.name,
          },
        });
      }
    }
  }
  console.log(`✓ 30 dự án, ${projectIds.length} bộ WBS/Zone/BOQ/Hợp đồng đã tạo`);

  // ------------------------------------------------------------------
  // 4. MUA HÀNG MR → PO → NHẬP KHO → XUẤT/THU HỒI/CHUYỂN KHO
  // ------------------------------------------------------------------
  const poByProject = new Map<string, string[]>();
  for (let p = 6; p < 30; p++) {
    const id = projectIds[p];
    const pm = users.filter((u) => u.role === "PM_SITE")[p % 5];
    const mrId = `mr${String(p + 1).padStart(2, "0")}`;
    const chosenItems = [itemBySku.get("PIPE-HDPE-63")!, itemBySku.get("RB-PGV-101")!, itemBySku.get("RB-1804-SAM")!];
    await prisma.materialRequest.create({
      data: {
        id: mrId, mrNo: docNo("MR"), projectId: id, requestedBy: pm.name,
        neededDate: daysAgo(40 - p), requestType: "PURCHASE", status: "FULFILLED",
        lines: {
          create: chosenItems.map((it) => ({
            itemId: it.id, requestedQty: 120, uom: it.def.baseUom, baseQty: 120,
            boqAllowedBaseQty: 500, alreadyIssuedBaseQty: 0,
          })),
        },
      },
    });
    const poIds: string[] = [];
    const sup = suppliers[p % suppliers.length];
    const poId = `po${String(p + 1).padStart(2, "0")}`;
    poIds.push(poId);
    let poTotal = 0;
    const poLineData = chosenItems.map((it, k) => {
      const qty = 120 + k * 20;
      const unitPrice = Math.round(it.def.cost * 1.06);
      poTotal += qty * unitPrice;
      return { itemId: it.id, qty, uom: it.def.baseUom, baseQty: qty, unitPrice, receivedBaseQty: qty };
    });
    await prisma.purchaseOrder.create({
      data: {
        id: poId, poNo: docNo("PO"), supplierId: sup.id, projectId: id,
        materialRequestId: mrId, status: "RECEIVED", expectedDeliveryDate: daysAgo(35 - p),
        totalAmount: poTotal, lines: { create: poLineData },
      },
    });
    // Phiếu nhập kho GRN_PO
    const moveId = `mov_grn_${p}`;
    await prisma.stockMovement.create({
      data: {
        id: moveId, docNo: docNo("NK"), movementType: "GRN_PO", toWarehouseId: "wh01",
        projectId: id, referenceDocNo: `PO-${YEAR}-${String(seq.get("PO") ?? 0).padStart(5, "0")}`,
        status: "POSTED", createdBy: "u_wh1", postedAt: daysAgo(34 - p),
        lines: { create: poLineData.map((l) => ({
          itemId: l.itemId, inputQty: l.qty, inputUom: l.uom, baseQty: l.baseQty,
          unitCostAtPosting: l.unitPrice, totalCost: l.qty * l.unitPrice,
          lotNo: `LOT-${YEAR}-${String(p + 1).padStart(3, "0")}`,
        })) },
      },
    });
    for (const l of poLineData) {
      const bal = await prisma.stockBalance.findFirst({ where: { warehouseId: "wh01", itemId: l.itemId, projectId: null } });
      if (bal) await prisma.stockBalance.update({ where: { id: bal.id }, data: { onHandBaseQty: { increment: l.baseQty } } });
    }
    // Hóa đơn NCC + thanh toán 70%
    const invId = `pinv${String(p + 1).padStart(2, "0")}`;
    const paid = Math.round(poTotal * 0.7);
    await prisma.purchaseInvoice.create({
      data: {
        id: invId, invoiceNo: `HD-NCC-${YEAR}-${String(p + 1).padStart(4, "0")}`,
        supplierId: sup.id, projectId: id, poId, amount: poTotal, vatRate: 0.08,
        vatAmount: Math.round(poTotal - poTotal / 1.08), paidAmount: paid,
        status: "PARTIAL_PAID", dueDate: daysAgo(5), createdBy: "u_acc",
      },
    });
    const spayNo = docNo("SPAY");
    await prisma.supplierPayment.create({
      data: { paymentNo: spayNo, invoiceId: invId, amount: paid, note: `Thanh toán 70% PO ${poIds[0]}`, createdBy: "u_acc", paidAt: daysAgo(10) },
    });
    await prisma.payment.create({
      data: {
        paymentNo: docNo("PC"), direction: "OUTBOUND_AP", projectId: id,
        targetType: "SUPPLIER", targetName: sup.name, referenceDocNo: spayNo,
        amount: paid, paymentDate: daysAgo(10), notes: `Thanh toán NCC ${sup.name}`,
      },
    });
    // Phiếu xuất kho công trình
    const issueQty = Math.round(chosenItems[0].def.min * 0.4);
    const issueItem = chosenItems[0];
    await prisma.stockMovement.create({
      data: {
        docNo: docNo("XK"), movementType: "ISSUE_PROJECT", fromWarehouseId: "wh01",
        projectId: id, status: "POSTED", createdBy: "u_wh1", postedAt: daysAgo(14 - p % 10),
        lines: { create: [{
          itemId: issueItem.id, inputQty: issueQty, inputUom: issueItem.def.baseUom, baseQty: issueQty,
          unitCostAtPosting: issueItem.def.cost, totalCost: issueQty * issueItem.def.cost,
          lotNo: `LOT-${YEAR}-${String(p + 1).padStart(3, "0")}`,
        }] },
      },
    });
    const balIssue = await prisma.stockBalance.findFirst({ where: { warehouseId: "wh01", itemId: issueItem.id, projectId: null } });
    if (balIssue) await prisma.stockBalance.update({ where: { id: balIssue.id }, data: { onHandBaseQty: { decrement: issueQty } } });
    // Thu hồi cuộn dư (1 dự án / 4)
    if (p % 4 === 0) {
      await prisma.stockMovement.create({
        data: {
          docNo: docNo("TH"), movementType: "RETURN_PROJECT", toWarehouseId: "wh01",
          projectId: id, status: "POSTED", createdBy: "u_wh1", postedAt: daysAgo(8),
          lines: { create: [{
            itemId: issueItem.id, inputQty: 25, inputUom: issueItem.def.baseUom, baseQty: 25,
            unitCostAtPosting: issueItem.def.cost, totalCost: 25 * issueItem.def.cost,
          }] },
        },
      });
      if (balIssue) await prisma.stockBalance.update({ where: { id: balIssue.id }, data: { onHandBaseQty: { increment: 25 } } });
    }
    poByProject.set(id, poIds);
  }
  // Chuyển trực tiếp dự án cũ → mới (1 ca demo)
  await prisma.stockMovement.create({
    data: {
      docNo: docNo("DC"), movementType: "RETURN_PROJECT", toWarehouseId: "wh02", projectId: projectIds[10],
      status: "POSTED", createdBy: "u_wh2", notes: "Hoàn dự án nguồn trước khi chuyển sang dự án mới",
      lines: { create: [{ itemId: itemBySku.get("RB-1804-SAM")!.id, inputQty: 40, inputUom: "cái", baseQty: 40, unitCostAtPosting: 62_000, totalCost: 2_480_000 }] },
    },
  });
  await prisma.stockMovement.create({
    data: {
      docNo: docNo("DC"), movementType: "ISSUE_PROJECT", fromWarehouseId: "wh02", projectId: projectIds[11],
      status: "POSTED", createdBy: "u_wh2", notes: "Nhận chuyển trực tiếp từ DEMO-26-011",
      lines: { create: [{ itemId: itemBySku.get("RB-1804-SAM")!.id, inputQty: 40, inputUom: "cái", baseQty: 40, unitCostAtPosting: 62_000, totalCost: 2_480_000 }] },
    },
  });
  console.log("✓ MR/PO/Nhập kho/Xuất/Thu hồi/Chuyển dự án đã tạo");

  // ------------------------------------------------------------------
  // 5. DSR, CHẤM CÔNG, TẠM ỨNG LƯƠNG, QA/QC, THẦU PHỤ, VÍ, BẢO HÀNH
  // ------------------------------------------------------------------
  const casualWorkers = workers.filter((w) => w.workerType === "DAILY_CASUAL");
  const internalWorkers = workers.filter((w) => w.workerType === "INTERNAL_TECH");
  console.log("✓ Bắt đầu tạo DSR / chấm công / QAQC / thầu phụ...");

  for (let p = 6; p < 30; p++) {
    const id = projectIds[p];
    const status = statuses[p];
    const pm = users.filter((u) => u.role === "PM_SITE")[p % 5];
    const dsrCount = 3 + (p % 4);
    for (let d = 0; d < dsrCount; d++) {
      const dayOffset = 2 + d * 3 + (p % 3);
      const reportDate = daysAgo(dayOffset);
      const dsrId = `dsr${idxStr(p)}_${d + 1}`;
      const status = d === 0 && p % 6 === 0 ? "SUBMITTED" : d === 1 && p % 11 === 0 ? "REJECTED" : "APPROVED";
      const chosenWorkers = [
        casualWorkers[(p * 3 + d) % 30], casualWorkers[(p * 3 + d + 1) % 30],
        casualWorkers[(p * 3 + d + 2) % 30], internalWorkers[(p + d) % 8],
      ];
      const tsLines = chosenWorkers.map((w) => {
        const units = w.workerType === "INTERNAL_TECH" ? 1 : pick([0.5, 1]);
        const ot = rnd() < 0.3 ? 1 : 0;
        const allow = w.defaultSiteAllowance;
        return {
          worker: w, shift: units === 1 ? "FULL_DAY" : "MORNING", workUnits: units,
          overtimeHours: ot, siteAllowanceAmount: allow,
          cost: laborCost(w.workerType, w.monthlyBaseSalary, w.dailyWageRate, units, ot, allow),
        };
      });
      await prisma.dailySiteReport.create({
        data: {
          id: dsrId, reportNo: docNo("DSR"), projectId: id, reportDate,
          weatherAm: pick(["SUNNY", "SUNNY", "CLOUDY", "RAIN"]),
          weatherPm: pick(["SUNNY", "CLOUDY", "RAIN"]),
          totalWorkers: chosenWorkers.length,
          equipmentUsageJson: d % 2 === 0 ? JSON.stringify([{ name: "Máy đào mini Kobelco", hours: 3.5, qty: 1 }, { name: "Máy hàn nhiệt HDPE", hours: 2, qty: 1 }]) : null,
          issuesBlockers: status === "REJECTED" ? "Thiếu ảnh nghiệm thu trước khi lấp đất" : d === 2 && p % 5 === 0 ? "Mặt bằng cổng phụ đang thi công, điều chỉnh tuyến ống" : null,
          rejectReason: status === "REJECTED" ? "Ảnh hiện trường chưa rõ khối lượng" : null,
          status, createdBy: pm.name,
          approvedBy: status === "APPROVED" ? "Cao Hưởng (CEO)" : null,
          approvedAt: status === "APPROVED" ? reportDate : null,
        },
      });
      const workTitles = ["Đào rãnh trục chính", "Rải ống HDPE Ø63", "Lắp van điện từ & hộp van", "Đi dây tín hiệu", "Lắp đầu tưới Spray", "Thử áp đường ống", "Chạy thử Zone"];
      const zoneId = `zn${idxStr(p)}_${(d % zoneCountOf(p)) + 1}`;
      await prisma.dailyWorkLog.create({
        data: {
          dsrId, projectId: id, taskId: `tsk${idxStr(p)}_${(d % 5) + 2}`,
          zoneId, workItemId: `WT-${String((d % 12) + 1).padStart(2, "0")}`,
          subcontractorId: p % 3 === 0 ? `sub${(p % 5) + 1}` : null,
          workTitle: workTitles[d % workTitles.length],
          qtyDoneToday: Math.round(between(25, 140)),
          uom: pick(["m", "điểm", "bộ"]),
          workStatus: status === "SUBMITTED" ? "IN_PROGRESS" : pick(["IN_PROGRESS", "READY_FOR_WIR"]),
          notes: "Ghi nhận sản lượng thực tế tại hiện trường",
        },
      });
      await prisma.laborTimesheet.createMany({
        data: tsLines.map((t) => ({
          dsrId, projectId: id, workerId: t.worker.id, workDate: reportDate,
          shift: t.shift, workUnits: t.workUnits, overtimeHours: t.overtimeHours,
          siteAllowanceAmount: t.siteAllowanceAmount, computedLaborCost: t.cost,
          assignedWorkNote: `DSR ${dayOffset}`,
          approvedBy: status === "APPROVED" ? "Cao Hưởng (CEO)" : null,
        })),
      });
    }

    // Phiếu tạm ứng / chi lương công nhật
    if (p % 2 === 0) {
      const w = casualWorkers[p % 30];
      const amount = Math.round(between(1_500_000, 4_500_000), -3);
      const settleId = `settle${idxStr(p)}`;
      await prisma.laborAdvanceSettlement.create({
        data: {
          id: settleId, docNo: docNo("TL"), projectId: id, workerId: w.id,
          txType: p % 4 === 0 ? "ADVANCE" : "WEEKLY_PAYOUT",
          grossAmount: amount, deductedAdvanceAmount: 0, netPayableAmount: amount,
          periodFrom: daysAgo(25), periodTo: daysAgo(5), status: "PAID",
          paidAt: daysAgo(4),
        },
      });
      await prisma.payment.create({
        data: {
          paymentNo: docNo("PC"), direction: "OUTBOUND_AP", projectId: id,
          targetType: "WORKER", targetName: w.fullName, referenceDocNo: `TL-${YEAR}-${String(seq.get("TL") ?? 0).padStart(5, "0")}`,
          amount, paymentDate: daysAgo(4), notes: "Chi tạm ứng / công nhật",
        },
      });
    }

    // QA/QC 6 loại biểu mẫu
    if (p >= 8) {
      const qaqcTypes = ["SUBMITTAL", "MIR", "WIR", "PRESSURE_TEST", "COMMISSIONING"];
      if (["HANDED_OVER", "WARRANTY"].includes(status)) qaqcTypes.push("HANDOVER");
      for (let qi = 0; qi < qaqcTypes.length; qi++) {
        const type = qaqcTypes[qi];
        const approved = qi < qaqcTypes.length - 1 || ["HANDED_OVER", "WARRANTY"].includes(status);
        const payload: Record<string, unknown> = { result: approved ? "ĐẠT" : "ĐẠT" };
        if (type === "SUBMITTAL") { payload.specItem = "Đầu tưới Rain Bird 1804-SAM"; payload.specBrand = "Rain Bird / 1804-SAM"; payload.supplierIdx = 0; payload.coCqDoc = "CO-CQ & Datasheet kèm theo"; }
        if (type === "PRESSURE_TEST") { payload.testPressureBar = 7.5; payload.durationMinutes = 60; }
        if (type === "COMMISSIONING") { payload.measuredFlowM3h = 4.6; payload.controllerProgram = "05:30 & 17:30 — 12 phút"; payload.coverageCheck = "Độ phủ > 95%"; }
        if (type === "MIR") { payload.lotRef = `LOT-${YEAR}-${p}`; payload.inspectedQty = "120 cái / 500m ống"; }
        if (type === "WIR") { payload.hiddenWork = "Tuyến ống trước lấp đất"; payload.elevationSpec = "Chôn sâu 35cm, lót cát 10cm"; }
        if (type === "HANDOVER") { payload.asBuiltDocs = "Bản vẽ hoàn công & sơ đồ Zone"; payload.omGuide = "Đã bàn giao sổ O&M"; }
        await prisma.qaqcForm.create({
          data: {
            id: `qa${idxStr(p)}_${type}`, formNo: docNo(type === "PRESSURE_TEST" ? "PT" : type === "COMMISSIONING" ? "COM" : type === "HANDOVER" ? "HO" : type.slice(0, 3).toUpperCase()),
            projectId: id, zoneId: `zn${idxStr(p)}_1`, formType: type,
            title: `Biên bản ${type} — ${projectNames[p]}`,
            status: approved ? "APPROVED" : "SUBMITTED",
            formPayloadJson: JSON.stringify(payload),
            signedByClientName: approved ? "TVGS Chủ đầu tư" : null,
            signedAt: approved ? daysAgo(5) : null,
            createdAt: daysAgo(12),
          },
        });
      }
      // IPC sinh từ nghiệm thu cho vài dự án
      if (p % 6 === 0) {
        const contract = await prisma.contract.findUnique({ where: { id: `ctr${idxStr(p)}` } });
        if (contract) {
          const gross = Math.round(between(25_000_000, 75_000_000), -5);
          const ret = Math.round(gross * 0.05);
          await prisma.invoiceIpc.create({
            data: {
              ipcNo: docNo("IPC"), projectId: id, contractId: contract.id,
              qaqcFormId: `qa${idxStr(p)}_WIR`,
              grossAmount: gross, retentionDeducted: ret, previousBilledAmount: 0,
              netPayableAmount: gross - ret, status: "INVOICED", dueDate: daysAgo(3),
            },
          });
        }
      }
    }

    // Thầu phụ
    if (p % 3 === 0) {
      const sub = await prisma.subcontractor.findUnique({ where: { id: `sub${(p % 5) + 1}` } })!;
      const orderId = `sord${idxStr(p)}`;
      const amount = Math.round(between(60_000_000, 240_000_000), -5);
      await prisma.subcontractOrder.create({
        data: {
          id: orderId, orderNo: docNo("GK"), projectId: id, subcontractorId: sub.id,
          scopeDescription: "Đào rãnh & lắp đặt đường ống trục chính theo bản vẽ",
          pricingMode: "UNIT_RATE", contractAmount: amount, status: "ACTIVE",
        },
      });
      const certified = Math.round(amount * 0.45);
      const retention = Math.round(certified * 0.05);
      const net = certified - retention;
      const payNo = docNo("PC");
      const pay = await prisma.payment.create({
        data: {
          paymentNo: payNo, direction: "OUTBOUND_AP", projectId: id,
          targetType: "SUBCONTRACTOR", targetName: sub.name, referenceDocNo: orderId,
          amount: net, paymentDate: daysAgo(6), notes: "Thanh toán nghiệm thu đợt 1",
        },
      });
      await prisma.subcontractProgress.create({
        data: {
          subcontractOrderId: orderId, periodNo: 1, linkedWorkLogsQty: 120,
          workDonePct: 45, certifiedAmount: certified, retentionHeldAmount: retention,
          netPayableAmount: net, paymentId: pay.id, approvedBy: "Cao Hưởng (CEO)",
        },
      });
    }

    // Chi phí hiện trường (ca máy, nhiên liệu, chi phí chung)
    for (let e = 0; e < 3; e++) {
      const amount = Math.round(between(450_000, 6_500_000), -3);
      await prisma.projectExpense.create({
        data: {
          expenseNo: docNo("CP"), projectId: id, submittedBy: pm.name,
          expenseCategory: e === 0 ? "EQUIPMENT_RENTAL" : e === 1 ? "FUEL" : "SITE_OVERHEAD",
          description: ["Thuê máy đào mini 1 ca", "Xăng dầu xe vận chuyển vật tư", "Ăn ở & vận chuyển đoàn thi công"][e],
          amount, expenseDate: daysAgo(8 + e * 4), status: "APPROVED", approvedBy: "Cao Hưởng (CEO)",
        },
      });
    }

    // Ví kỹ sư: tạm ứng + khai báo chi
    if (p % 5 === 0) {
      const wallet = await prisma.engineerWallet.findUnique({ where: { userId: pm.id } })!;
      const adv = Math.round(between(3_000_000, 10_000_000), -3);
      const advNo = docNo("TU");
      await prisma.cashAdvanceRequest.create({
        data: {
          requestNo: advNo, walletId: wallet.id, projectId: id, amount: adv,
          purpose: "Tạm ứng chi phí hiện trường tuần thi công", status: "DISBURSED",
          approvedBy: "Cao Hưởng (CEO)", approvedAt: daysAgo(20),
          disbursedBy: "Nguyễn Thu Hà (Kế toán)", disbursedAt: daysAgo(19),
        },
      });
      await prisma.engineerWallet.update({ where: { id: wallet.id }, data: { balance: { increment: adv } } });
      await prisma.walletTransaction.create({
        data: {
          txnNo: docNo("WT"), walletId: wallet.id, type: "ADVANCE", amount: adv,
          balanceAfter: wallet.balance + adv, projectId: id, refType: "CASH_ADVANCE",
          note: `Giải ngân tạm ứng ${advNo}`, createdBy: "Nguyễn Thu Hà (Kế toán)", createdAt: daysAgo(19),
        },
      });
      const claimAmt = Math.round(adv * 0.65);
      const cat = categoryIds[p % categoryIds.length];
      const claimNo = docNo("CT");
      const claim = await prisma.expenseClaim.create({
        data: {
          claimNo, walletId: wallet.id, projectId: id, categoryId: cat.id, amount: claimAmt,
          description: "Chi cơm đoàn & xăng xe đi công trình", expenseDate: daysAgo(12),
          status: "APPROVED", approvedBy: "Cao Hưởng (CEO)", approvedAt: daysAgo(11),
        },
      });
      const newBal = wallet.balance + adv - claimAmt;
      await prisma.engineerWallet.update({ where: { id: wallet.id }, data: { balance: newBal } });
      await prisma.walletTransaction.create({
        data: {
          txnNo: docNo("WT"), walletId: wallet.id, type: "EXPENSE", amount: -claimAmt,
          balanceAfter: newBal, projectId: id, refType: "EXPENSE_CLAIM", refId: claim.id,
          note: `Duyệt chi ${claimNo}`, createdBy: "Nguyễn Thu Hà (Kế toán)", createdAt: daysAgo(11),
        },
      });
      await prisma.projectExpense.create({
        data: {
          expenseNo: docNo("CP"), projectId: id, submittedBy: pm.name, expenseCategory: "SITE_OVERHEAD",
          description: `Hoàn ứng chi phí ${claimNo}`, amount: claimAmt, expenseDate: daysAgo(12),
          status: "APPROVED", approvedBy: "Cao Hưởng (CEO)",
        },
      });
    }

    // Bảo hành & Ticket O&M cho dự án đã bàn giao
    if (["HANDED_OVER", "WARRANTY"].includes(status)) {
      const contractId = `ctr${idxStr(p)}`;
      const handoverId = `qa${idxStr(p)}_HANDOVER`;
      const start = daysAgo(60);
      const end = new Date(start.getTime() + 365 * 86400000);
      const nextPm = daysAgo(p % 2 === 0 ? -12 : 5); // nửa quá hạn, nửa sắp tới để demo cron
      const wid = `war${idxStr(p)}`;
      await prisma.warrantyRecord.create({
        data: {
          id: wid, projectId: id, contractId, handoverFormId: handoverId,
          startDate: start, endDate: end, maintenanceFrequency: "QUARTERLY", nextPmDate: nextPm,
        },
      });
      for (let t = 0; t < 2; t++) {
        const resolved = t === 0;
        const charge = resolved ? Math.round(between(1_500_000, 6_000_000), -3) : 0;
        const parts = resolved ? Math.round(between(300_000, 1_200_000), -3) : 0;
        await prisma.serviceTicket.create({
          data: {
            ticketNo: docNo("ST"), projectId: id, warrantyRecordId: wid,
            ticketType: t === 0 ? "PAID_SERVICE" : "SCHEDULED_PM",
            issueDescription: t === 0 ? "Rò rỉ tuyến ống nhánh Zone 02, thay van & đầu tưới" : "Kiểm tra lịch tưới, vệ sinh lọc định kỳ",
            assignedTo: "Ngô Thị Lan Anh", scheduledDate: daysAgo(8 - t * 10),
            resolvedAt: resolved ? daysAgo(7) : null,
            partsUsedCost: parts, chargeAmount: charge, status: resolved ? "RESOLVED" : "OPEN",
          },
        });
        if (resolved) {
          await prisma.payment.create({
            data: {
              paymentNo: docNo("PT"), direction: "INBOUND_AR", projectId: id,
              targetType: "CUSTOMER", targetName: customers[p % customers.length].name,
              amount: charge, paymentDate: daysAgo(7), notes: "Thu phí dịch vụ bảo trì O&M",
            },
          });
          if (parts > 0) {
            await prisma.projectExpense.create({
              data: {
                expenseNo: docNo("CP"), projectId: id, submittedBy: "Ngô Thị Lan Anh",
                expenseCategory: "SITE_OVERHEAD", description: "Vật tư bảo hành đã thay thế",
                amount: parts, expenseDate: daysAgo(7), status: "APPROVED", approvedBy: "Cao Hưởng (CEO)",
              },
            });
          }
        }
      }
    }
  }
  console.log("✓ DSR / chấm công / QAQC / thầu phụ / ví / bảo hành đã tạo");

  function idxStr(p: number) {
    return String(p + 1).padStart(2, "0");
  }
  function zoneCountOf(p: number) {
    const isAgri = p % 3 === 2 || p % 5 === 0;
    return isAgri ? 3 : 2 + (p % 2);
  }

  // ------------------------------------------------------------------
  // 6. CRM, BÁO GIÁ, RFQ, TÀI SẢN/KHẤU HAO, MAT-REC, LƯƠNG, THÔNG BÁO
  // ------------------------------------------------------------------
  const leadStages = ["NEW", "CONTACTED", "SURVEYING", "QUOTED", "NEGOTIATION", "WON", "LOST"];
  for (let i = 0; i < 16; i++) {
    const stage = leadStages[i % leadStages.length];
    const leadId = `lead${String(i + 1).padStart(2, "0")}`;
    await prisma.crmLead.create({
      data: {
        id: leadId, leadNo: docNo("CRM"), name: `Cơ hội ${projectNames[i]}`,
        contactName: customers[i % customers.length].name, phone: `09${String(2000000 + i * 98765)}`,
        source: pick(["REFERRAL", "WEBSITE", "ZALO", "EVENT"]), stage,
        expectedValue: Math.round(between(150_000_000, 1_200_000_000), -6),
        probability: stage === "WON" ? 100 : stage === "LOST" ? 0 : 10 + (leadStages.indexOf(stage) * 15),
        lostReason: stage === "LOST" ? pick(["Giá cao hơn đối thủ 12%", "Chọn nhà thầu có sẵn đội tại chỗ", "Chủ đầu tư tạm dừng đầu tư"]) : null,
        ownerName: users[9].name, nextActionDate: daysAgo(-5 - i),
        customerId: customers[i % customers.length].id, createdBy: users[9].name,
      },
    });
    if (stage === "WON" || stage === "QUOTED" || stage === "NEGOTIATION") {
      await prisma.quotation.create({
        data: {
          quoteNo: docNo("BG"), title: `Báo giá hệ thống tưới ${projectNames[i]}`,
          leadId, customerId: customers[i % customers.length].id,
          amount: Math.round(between(180_000_000, 1_350_000_000), -6),
          status: stage === "WON" ? "WON" : "SENT", validUntil: daysAgo(-20),
          createdBy: users[9].name,
        },
      });
    }
  }

  // RFQ so sánh nhà cung cấp
  for (let i = 0; i < 7; i++) {
    const projectId = projectIds[8 + i * 2];
    const rfqId = `rfq${i + 1}`;
    await prisma.rfq.create({
      data: {
        id: rfqId, rfqNo: docNo("RFQ"), projectId, title: `Mời báo giá thiết bị tưới ${projectNames[8 + i * 2]}`,
        deadline: daysAgo(5), status: i < 4 ? "AWARDED" : "OPEN", createdBy: "Trần Đức Mạnh (Thủ kho chính)",
        lines: { create: [
          { itemId: itemBySku.get("RB-ESP-TM2-12")!.id, qty: 3, uom: "bộ" },
          { itemId: itemBySku.get("PIPE-HDPE-63")!.id, qty: 600, uom: "m" },
        ] },
      },
    });
    for (let q = 0; q < 3; q++) {
      await prisma.rfqQuote.create({
        data: {
          rfqId, supplierId: suppliers[(i + q) % 4].id,
          totalAmount: Math.round(between(38_000_000, 62_000_000), -5),
          leadTimeDays: 5 + q * 3,
          notes: `Bảo hành 12 tháng, giao ${5 + q * 3} ngày`,
          isSelected: i < 4 && q === 0,
          createdBy: "Trần Đức Mạnh (Thủ kho chính)",
        },
      });
    }
  }

  // Tài sản cố định & khấu hao
  const assetDefs = [
    ["MÁY-ĐÀO-01", "Máy xúc mini Kobelco SK35", "MACHINERY", 465_000_000, 60],
    ["MÁY-HÀN-01", "Máy hàn nhiệt HDPE Ritmo 160", "MACHINERY", 128_000_000, 48],
    ["XE-TẢI-01", "Xe tải bán tải Ford Ranger", "VEHICLE", 820_000_000, 72],
    ["MÁY-PHÁT-01", "Máy phát điện Honda 5kW", "MACHINERY", 42_000_000, 36],
    ["MÁY-CẮT-01", "Máy cắt rãnh nền", "MACHINERY", 96_000_000, 48],
    ["XE-CẨU-01", "Xe cẩu thùng 3 tấn", "VEHICLE", 515_000_000, 84],
    ["TỦ-DỰ-PHÒNG-01", "Tủ điều khiển dự phòng 12 zone", "TOOL", 13_800_000, 36],
    ["MÁY-THỬ-01", "Máy thử áp cao áp 16 bar", "TOOL", 28_000_000, 36],
  ] as const;
  for (let i = 0; i < assetDefs.length; i++) {
    const [assetCode, name, category, cost, months] = assetDefs[i];
    const aid = `ast${i + 1}`;
    await prisma.fixedAsset.create({
      data: {
        id: aid, assetCode, name, category, purchaseDate: daysAgo(240 + i * 15),
        purchaseCost: cost, salvageValue: Math.round(cost * 0.05), usefulLifeMonths: months,
        projectId: i < 4 ? projectIds[6 + i] : null, status: "ACTIVE",
        createdBy: "Cao Hưởng (CEO)",
      },
    });
    const monthly = Math.round((cost * 0.95 / months));
    for (let k = 1; k <= 3; k++) {
      const period = `2026-${String(9 + k).padStart(2, "0")}`;
      let expenseId: string | null = null;
      if (i < 4) {
        expenseId = `expdep_${aid}_${period}`;
        await prisma.projectExpense.create({
          data: {
            id: expenseId, expenseNo: docNo("CP"), projectId: projectIds[6 + i],
            submittedBy: "Nguyễn Thu Hà (Kế toán)", expenseCategory: "EQUIPMENT_RENTAL",
            description: `Khấu hao ${assetCode} kỳ ${period}`, amount: monthly,
            expenseDate: new Date(Date.UTC(YEAR, 8 + k, 28)), status: "APPROVED", approvedBy: "Cao Hưởng (CEO)",
          },
        });
      }
      await prisma.assetDepreciation.create({
        data: { assetId: aid, period, amount: monthly, expenseId, createdBy: "Nguyễn Thu Hà (Kế toán)" },
      });
    }
  }

  // MAT-REC đối soát vật tư cuối công trình
  for (let i = 0; i < 6; i++) {
    const projectId = projectIds[20 + i];
    const snapshot = [itemBySku.get("PIPE-HDPE-63")!, itemBySku.get("RB-1804-SAM")!, itemBySku.get("RB-PGV-101")!].map((it) => ({
      itemId: it.id, sku: it.def.sku, name: it.def.name, baseUom: it.def.baseUom,
      allowedBaseQty: 500, issuedBaseQty: 520, returnedBaseQty: 15, netUsedQty: 505,
      varianceQty: 5, variancePct: 1, allowedCost: 500 * it.def.cost,
      issuedCost: 520 * it.def.cost, returnedCost: 15 * it.def.cost, netCost: 505 * it.def.cost,
    }));
    await prisma.materialReconciliation.create({
      data: {
        recNo: docNo("MAT"), projectId, boqVersionId: `boq${idxStr(20 + i)}_v1`,
        status: i < 3 ? "APPROVED" : "SUBMITTED", snapshotJson: JSON.stringify(snapshot),
        totalAllowedCost: Math.round(snapshot.reduce((s, r) => s + r.allowedCost, 0)),
        totalIssuedCost: Math.round(snapshot.reduce((s, r) => s + r.issuedCost, 0)),
        totalReturnedCost: Math.round(snapshot.reduce((s, r) => s + r.returnedCost, 0)),
        variancePct: 1.0, notes: "Đối soát vật tư sau hoàn công, chênh hao hụt trong định mức",
        createdBy: "Trần Đức Mạnh (Thủ kho chính)",
        approvedBy: i < 3 ? "Cao Hưởng (CEO)" : null,
        approvedAt: i < 3 ? daysAgo(10) : null,
      },
    });
  }

  // Chấm công nội bộ tháng 11 (không gắn DSR) để bản lương tháng 11 & BHXH/TNCN có số liệu
  const novTimesheets: Array<{
    projectId: string; workerId: string; workDate: Date; shift: string; workUnits: number;
    overtimeHours: number; siteAllowanceAmount: number; computedLaborCost: number; approvedBy: string;
  }> = [];
  for (let day = 2; day <= 26; day += 2) {
    const workDate = new Date(Date.UTC(YEAR, 10, day));
    for (const w of internalWorkers) {
      const units = 1;
      const ot = day % 6 === 0 ? 2 : 0;
      const allow = w.defaultSiteAllowance;
      novTimesheets.push({
        projectId: projectIds[(day + Number(w.id.slice(-2))) % 30],
        workerId: w.id, workDate, shift: "FULL_DAY", workUnits: units,
        overtimeHours: ot, siteAllowanceAmount: allow,
        computedLaborCost: laborCost(w.workerType, w.monthlyBaseSalary, w.dailyWageRate, units, ot, allow),
        approvedBy: "Cao Hưởng (CEO)",
      });
    }
  }
  await prisma.laborTimesheet.createMany({ data: novTimesheets });

  // Bảng lương tháng 11 (đã khóa) & 12 (tạm tính)
  await prisma.payrollLock.create({ data: { period: "2026-11", lockedBy: "Cao Hưởng (CEO)", note: "Chốt bảng lương tháng 11/2026" } });
  for (const period of ["2026-11", "2026-12"]) {
    const start = new Date(`${period}-01T00:00:00.000Z`);
    const end = new Date(Date.UTC(Number(period.slice(0, 4)), Number(period.slice(5, 7)), 1));
    const ts = await prisma.laborTimesheet.findMany({
      where: { workDate: { gte: start, lt: end }, OR: [{ dsrId: null }, { dsr: { status: "APPROVED" } }] },
    });
    const byWorker = new Map<string, { gross: number; units: number }>();
    for (const t of ts) {
      const row = byWorker.get(t.workerId) ?? { gross: 0, units: 0 };
      row.gross += t.computedLaborCost;
      row.units += t.workUnits;
      byWorker.set(t.workerId, row);
    }
    for (const w of workers) {
      const agg = byWorker.get(w.id);
      if (!agg || agg.gross <= 0) continue;
      const calc = calcPayroll(agg.gross, w.insuranceSalary, w.dependentCount);
      await prisma.payrollRecord.create({
        data: {
          period, workerId: w.id, workUnits: agg.units, allowance: 0,
          gross: Math.round(agg.gross), insuranceEmployee: calc.insEmp,
          insuranceEmployer: calc.insEmployer, taxableIncome: calc.taxable,
          personalIncomeTax: calc.tax, netPay: calc.net, leaveDays: period === "2026-11" ? 1 : 0,
          status: "FINALIZED", finalizedBy: "Nguyễn Thu Hà (Kế toán)",
        },
      });
    }
  }

  // Thông báo in-app
  const notifications = [
    ["DSR chờ duyệt: DEMO-26-007", "Kỹ sư Phạm Anh Dũng vừa gửi nhật ký thi công ngày 28/12, cần duyệt để ghi nhận P&L.", "/site-work", "WARNING", "DIRECTOR"],
    ["BOQ v2 chờ duyệt", "BOQ điều chỉnh sau khảo sát bổ sung đã được trình Giám đốc duyệt.", "/projects", "WARNING", "DIRECTOR"],
    ["Hóa đơn NCC HD-NCC-2026-0021", "Công ty TNHH Phân Phối Rain Bird VN — 128.400.000 đ, hạn thanh toán sắp tới.", "/reports", "INFO", "ACCOUNTING"],
    ["Tồn kho dưới mức tối thiểu: RB-1804-SAM", "Cần bổ sung đầu tưới Spray cho kho KHO-CHUNG.", "/warehouse", "DANGER", "WAREHOUSE"],
    ["Nhắc bảo trì quá hạn — DEMO-26-029", "Lịch bảo trì quý đến hạn ngày 18/12/2026.", "/warranty", "DANGER", "OM_TECH"],
    ["RFQ đã chọn NCC", "RFQ-2026-0001 đã chọn Công ty Rain Bird VN để lập PO.", "/rfq", "SUCCESS", "ACCOUNTING"],
    ["Đơn nghỉ phép chờ duyệt", "Thợ nội bộ NV-02 xin nghỉ 2 ngày.", "/payroll", "WARNING", "ACCOUNTING"],
    ["Chốt bảng lương 2026-11", "Đã khóa kỳ lương 2026-11 bởi Cao Hưởng (CEO).", "/payroll", "SUCCESS", "DIRECTOR"],
  ] as const;
  for (const [title, message, link, level, role] of notifications) {
    await prisma.notification.create({ data: { title, message, link, level, role } });
  }

  // DocSequence: khớp bộ đếm để ghi chứng từ mới không trùng số
  await prisma.docSequence.createMany({
    data: Array.from(seq.entries()).map(([key, value]) => ({ key, value })),
  });

  const counts = {
    users: await prisma.user.count(),
    workers: await prisma.worker.count(),
    customers: await prisma.customer.count(),
    suppliers: await prisma.supplier.count(),
    items: await prisma.item.count(),
    projects: await prisma.project.count(),
    surveys: await prisma.siteSurvey.count(),
    zones: await prisma.irrigationZone.count(),
    boqVersions: await prisma.boqVersion.count(),
    boqLines: await prisma.boqLine.count(),
    contracts: await prisma.contract.count(),
    milestones: await prisma.paymentMilestone.count(),
    ipcs: await prisma.invoiceIpc.count(),
    payments: await prisma.payment.count(),
    stockMovements: await prisma.stockMovement.count(),
    purchaseOrders: await prisma.purchaseOrder.count(),
    purchaseInvoices: await prisma.purchaseInvoice.count(),
    dsrs: await prisma.dailySiteReport.count(),
    timesheets: await prisma.laborTimesheet.count(),
    qaqcForms: await prisma.qaqcForm.count(),
    subcontractProgress: await prisma.subcontractProgress.count(),
    warrantyRecords: await prisma.warrantyRecord.count(),
    serviceTickets: await prisma.serviceTicket.count(),
    crmLeads: await prisma.crmLead.count(),
    rfqs: await prisma.rfq.count(),
    fixedAssets: await prisma.fixedAsset.count(),
    payrollRecords: await prisma.payrollRecord.count(),
    notifications: await prisma.notification.count(),
  };
  console.log("=== HOÀN TẤT SEED DEMO ===");
  console.log(JSON.stringify(counts, null, 2));
  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error("SEED FAILED:", e);
  await prisma.$disconnect();
  process.exit(1);
});
