import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { calculateLaborDayCost } from "../src/lib/domain/irrigation-math";
import { hashPassword } from "../src/lib/password";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding ERPIRR database...");

  // Xóa dữ liệu cũ theo thứ tự phụ thuộc để seed idempotent
  await prisma.idempotencyKey.deleteMany();
  await prisma.payrollLock.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.comment.deleteMany();
  await prisma.projectMember.deleteMany();
  await prisma.savedView.deleteMany();
  await prisma.serviceTicket.deleteMany();
  await prisma.warrantyRecord.deleteMany();
  await prisma.walletTransaction.deleteMany();
  await prisma.walletTransfer.deleteMany();
  await prisma.expenseClaim.deleteMany();
  await prisma.cashAdvanceRequest.deleteMany();
  await prisma.engineerWallet.deleteMany();
  await prisma.expenseContentTemplate.deleteMany();
  await prisma.cashCategory.deleteMany();
  await prisma.projectExpense.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.invoiceIpc.deleteMany();
  await prisma.qaqcForm.deleteMany();
  await prisma.subcontractProgress.deleteMany();
  await prisma.subcontractOrder.deleteMany();
  await prisma.laborTimesheet.deleteMany();
  await prisma.laborAdvanceSettlement.deleteMany();
  await prisma.dailyWorkLog.deleteMany();
  await prisma.dailySiteReport.deleteMany();
  await prisma.projectTask.deleteMany();
  await prisma.workItemCatalog.deleteMany();
  await prisma.subcontractor.deleteMany();
  await prisma.worker.deleteMany();
  await prisma.stockMovementLine.deleteMany();
  await prisma.stockMovement.deleteMany();
  await prisma.stockBalance.deleteMany();
  await prisma.purchaseOrderLine.deleteMany();
  await prisma.supplierPayment.deleteMany();
  await prisma.purchaseInvoice.deleteMany();
  await prisma.purchaseOrder.deleteMany();
  await prisma.materialRequestLine.deleteMany();
  await prisma.materialRequest.deleteMany();
  await prisma.paymentMilestone.deleteMany();
  await prisma.variationOrderLine.deleteMany();
  await prisma.variationOrder.deleteMany();
  await prisma.projectBudget.deleteMany();
  await prisma.contract.deleteMany();
  await prisma.boqLine.deleteMany();
  await prisma.boqSection.deleteMany();
  await prisma.boqVersion.deleteMany();
  await prisma.irrigationZone.deleteMany();
  await prisma.siteSurvey.deleteMany();
  await prisma.warehouse.deleteMany();
  await prisma.project.deleteMany();
  await prisma.itemSubstitute.deleteMany();
  await prisma.itemKitComponent.deleteMany();
  await prisma.itemUomConversion.deleteMany();
  await prisma.item.deleteMany();
  await prisma.supplier.deleteMany();
  await prisma.customer.deleteMany();
  await prisma.oldAlias.deleteMany();
  await prisma.commune.deleteMany();
  await prisma.province.deleteMany();
  await prisma.docSequence.deleteMany();
  await prisma.user.deleteMany();

  // 0A. Địa giới hành chính VN mới: 34 tỉnh/TP + 3.321 xã/phường + alias tên cũ
  const dataDir = path.join(process.cwd(), "prisma", "data");
  const provinces = JSON.parse(fs.readFileSync(path.join(dataDir, "vn-provinces.json"), "utf8")) as Array<{
    code: number; name: string; codename: string; divisionType: string; phoneCode: number; shortCode: string;
  }>;
  const communes = JSON.parse(fs.readFileSync(path.join(dataDir, "vn-communes.json"), "utf8")) as Array<{
    code: number; name: string; codename: string; divisionType: string; provinceCode: number;
  }>;
  const oldAliases = JSON.parse(fs.readFileSync(path.join(dataDir, "vn-old-aliases.json"), "utf8")) as Array<{
    keyword: string; keywordNormalized: string; type: string; provinceCode: number; source: string;
  }>;
  await prisma.province.createMany({ data: provinces });
  await prisma.commune.createMany({ data: communes });
  await prisma.oldAlias.createMany({ data: oldAliases });
  console.log(`Seeded ${provinces.length} provinces, ${communes.length} communes, ${oldAliases.length} old-name aliases`);

  // 0B. Cây danh mục thu chi 2 cấp + gợi ý từ khóa/định mức
  await prisma.cashCategory.create({
    data: {
      code: "FIELD_MAT", name: "Vật tư & Vận chuyển", roleScope: "FIELD", sortOrder: 1,
      children: {
        create: [
          { code: "VT_PHU", name: "Vật tư phụ / tiêu hao", roleScope: "FIELD", sortOrder: 1, keywords: "keo,ốc vít,băng tan,dây thít,phụ kiện,vật tư phụ", defaultLimit: 2_000_000 },
          { code: "VAN_CHUYEN", name: "Vận chuyển / Gửi hàng", roleScope: "FIELD", sortOrder: 2, keywords: "vận chuyển,gửi hàng,xe tải,cước,chở hàng", defaultLimit: 1_500_000 },
        ],
      },
    },
  });
  await prisma.cashCategory.create({
    data: {
      code: "FIELD_TRAVEL", name: "Đi lại & Công tác", roleScope: "FIELD", sortOrder: 2,
      children: {
        create: [
          { code: "XANG_XE", name: "Xăng xe & Cầu đường", roleScope: "FIELD", sortOrder: 1, keywords: "đổ dầu,xăng,dầu diesel,cao tốc,phí cầu đường,gửi xe", defaultLimit: 500_000 },
          { code: "AN_O", name: "Ăn ở công tác", roleScope: "FIELD", sortOrder: 2, keywords: "ăn cơm,ăn uống,nhà nghỉ,khách sạn,công tác", defaultLimit: 300_000 },
        ],
      },
    },
  });
  await prisma.cashCategory.create({
    data: {
      code: "FIELD_SITE", name: "Hiện trường & Tiếp khách", roleScope: "FIELD", sortOrder: 3,
      children: {
        create: [
          { code: "UNG_CONG", name: "Ứng công thợ", roleScope: "FIELD", sortOrder: 1, keywords: "ứng công,tạm ứng thợ,công nhật,thợ", defaultLimit: 5_000_000 },
          { code: "TIEP_KHACH", name: "Tiếp khách hiện trường", roleScope: "FIELD", sortOrder: 2, keywords: "tiếp khách,nước uống,cà phê,ăn trưa", defaultLimit: 500_000 },
        ],
      },
    },
  });
  await prisma.cashCategory.create({
    data: {
      code: "ACC", name: "Kế toán & Nhà cung cấp", roleScope: "ACCOUNTING", sortOrder: 4,
      children: {
        create: [
          { code: "TT_NCC", name: "Thanh toán NCC", roleScope: "ACCOUNTING", sortOrder: 1, keywords: "nhà cung cấp,thanh toán ncc,công nợ" },
          { code: "THU_HD", name: "Thu đợt hợp đồng", roleScope: "ACCOUNTING", sortOrder: 2, keywords: "thu hợp đồng,tạm ứng,đợt thanh toán" },
          { code: "THU_VO", name: "Thu phát sinh (VO)", roleScope: "ACCOUNTING", sortOrder: 3, keywords: "phát sinh,vo,phụ lục" },
          { code: "THUE_PHI", name: "Thuế / Phí", roleScope: "ACCOUNTING", sortOrder: 4, keywords: "thuế,phí,hóa đơn" },
          { code: "CP_CHUNG", name: "Chi phí chung", roleScope: "ACCOUNTING", sortOrder: 5, keywords: "chi phí chung,văn phòng,quản lý" },
        ],
      },
    },
  });

  // 0B-2. Thư viện nội dung chi mẫu (gợi ý khi kỹ sư gõ phím)
  const catByCode = new Map(
    (await prisma.cashCategory.findMany()).map((c) => [c.code, c.id])
  );
  const templateSeed: Array<{ name: string; code: string; keywords: string; defaultAmount: number }> = [
    { name: "Đổ dầu xe máy đi công trình", code: "XANG_XE", keywords: "đổ dầu,xăng,dầu xe,xe máy", defaultAmount: 100_000 },
    { name: "Phí cầu đường / cao tốc", code: "XANG_XE", keywords: "cầu đường,cao tốc,phí đường", defaultAmount: 50_000 },
    { name: "Gửi xe tại công trình", code: "XANG_XE", keywords: "gửi xe,trông xe", defaultAmount: 20_000 },
    { name: "Mua keo, ốc vít, băng tan", code: "VT_PHU", keywords: "keo,ốc vít,băng tan,vật tư phụ", defaultAmount: 200_000 },
    { name: "Mua dây thít & phụ kiện nhỏ", code: "VT_PHU", keywords: "dây thít,phụ kiện,đầu nối", defaultAmount: 100_000 },
    { name: "Cước vận chuyển vật tư", code: "VAN_CHUYEN", keywords: "vận chuyển,cước,xe tải,chở hàng", defaultAmount: 500_000 },
    { name: "Gửi hàng xe khách / chành xe", code: "VAN_CHUYEN", keywords: "gửi hàng,xe khách,chành xe", defaultAmount: 200_000 },
    { name: "Ăn trưa công tác", code: "AN_O", keywords: "ăn trưa,ăn cơm,ăn uống", defaultAmount: 100_000 },
    { name: "Nhà nghỉ công tác", code: "AN_O", keywords: "nhà nghỉ,khách sạn,lưu trú", defaultAmount: 300_000 },
    { name: "Ứng công thợ đào rãnh", code: "UNG_CONG", keywords: "ứng công,thợ đào rãnh,tạm ứng thợ", defaultAmount: 2_000_000 },
    { name: "Tiếp khách tại công trình", code: "TIEP_KHACH", keywords: "tiếp khách,nước uống,cà phê", defaultAmount: 300_000 },
  ];
  await prisma.expenseContentTemplate.createMany({
    data: templateSeed.map((t) => ({
      name: t.name,
      normalizedName: t.name
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/đ/g, "d")
        .replace(/Đ/g, "D")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, " ")
        .trim(),
      categoryId: catByCode.get(t.code) ?? null,
      keywords: t.keywords,
      defaultAmount: t.defaultAmount,
      createdBy: "Seed",
    })),
  });

  // 0C. Users (RBAC) & khởi tạo bộ đếm chứng từ khớp dữ liệu seed
  const demoPasswordHash = hashPassword(process.env.SEED_DEMO_PASSWORD || "erpirr123");
  await prisma.user.createMany({
    data: [
      { email: "director@erpirr.vn", name: "Phạm Anh Dũng (Giám đốc)", role: "DIRECTOR", passwordHash: demoPasswordHash },
      { email: "sales@erpirr.vn", name: "Nguyễn Thu Hà (Kinh doanh)", role: "SALES", passwordHash: demoPasswordHash },
      { email: "design@erpirr.vn", name: "Trần Quốc Bảo (KS Thiết kế)", role: "DESIGN", passwordHash: demoPasswordHash },
      { email: "pm@erpirr.vn", name: "Nguyễn Minh Tuấn (CHT)", role: "PM_SITE", passwordHash: demoPasswordHash },
      { email: "warehouse@erpirr.vn", name: "Phạm Thị Lan (Thủ kho)", role: "WAREHOUSE", passwordHash: demoPasswordHash },
      { email: "accounting@erpirr.vn", name: "Lê Thị Hồng (Kế toán)", role: "ACCOUNTING", passwordHash: demoPasswordHash },
      { email: "om@erpirr.vn", name: "Đặng Văn Khoa (Kỹ thuật O&M)", role: "OM_TECH", passwordHash: demoPasswordHash },
    ],
  });

  await prisma.docSequence.createMany({
    data: [
      { key: "KH", value: 2 },
      { key: "NV", value: 2 },
      { key: "CN", value: 1 },
      { key: "TP", value: 1 },
      { key: "PRJ-HCM-26", value: 1 },
      { key: "PRJ-LD-26", value: 1 },
      { key: "UT", value: 1 },
    ],
  });

  // 1. Customers & Suppliers
  const [custVilla, custFarm] = await Promise.all([
    prisma.customer.create({
      data: {
        code: "KH-001",
        name: "Công ty CP Cảnh Quan Thảo Điền",
        customerType: "CONTRACTOR",
        phone: "0903 112 456",
        taxCode: "0312456789",
        billingAddress: "Thảo Điền, TP. Thủ Đức, TP.HCM",
      },
    }),
    prisma.customer.create({
      data: {
        code: "KH-002",
        name: "Trang trại Sầu riêng Hữu cơ Bảo Lộc",
        customerType: "FARM",
        phone: "0918 556 789",
        billingAddress: "Xã Lộc Ngãi, Bảo Lâm, Lâm Đồng",
      },
    }),
  ]);

  const supRainBird = await prisma.supplier.create({
    data: {
      code: "NCC-001",
      name: "Nhà phân phối Thiết bị Tưới Miền Nam (Rain Bird / Hunter)",
      brandSpecialty: "Rain Bird, Hunter, Azud",
      phone: "028 3899 1122",
      paymentTerms: "Công nợ 30 ngày",
      leadTimeDays: 5,
    },
  });

  // 2. Master Catalog Items (Vật tư, Ống cuộn/cây & Kit)
  const itemPump = await prisma.item.create({
    data: {
      sku: "PUMP-PED-4HP",
      partNumber: "CPM-400",
      name: "Máy bơm ly tâm trục ngang Pedrollo 4HP - 3 pha",
      itemType: "PRODUCT",
      category: "PUMP",
      brand: "Pedrollo",
      baseUom: "bộ",
      standardCost: 14_500_000,
      listPrice: 18_200_000,
      trackSerial: true,
    },
  });

  const itemController = await prisma.item.create({
    data: {
      sku: "CTRL-RB-ESP8",
      partNumber: "ESP-TM2-8WIFI",
      name: "Bộ điều khiển tưới thông minh Rain Bird ESP-TM2 8 Zone (Wi-Fi)",
      itemType: "PRODUCT",
      category: "CONTROLLER",
      brand: "Rain Bird",
      baseUom: "bộ",
      standardCost: 5_200_000,
      listPrice: 6_800_000,
      trackSerial: true,
    },
  });

  const itemValve = await prisma.item.create({
    data: {
      sku: "VAL-RB-100PGA",
      partNumber: "100-PGA",
      name: "Van điện từ Rain Bird 100-PGA Ø34 (24VAC)",
      itemType: "PRODUCT",
      category: "VALVE",
      brand: "Rain Bird",
      baseUom: "cái",
      standardCost: 920_000,
      listPrice: 1_250_000,
    },
  });

  const itemSprayBody = await prisma.item.create({
    data: {
      sku: "RB-1804",
      partNumber: "1804-SAM",
      name: "Thân tưới Pop-up Rain Bird 1804 (nâng 10cm, van 1 chiều)",
      itemType: "PRODUCT",
      category: "SPRINKLER",
      brand: "Rain Bird",
      baseUom: "cái",
      standardCost: 115_000,
      listPrice: 165_000,
    },
  });

  const itemNozzle = await prisma.item.create({
    data: {
      sku: "RB-10VAN",
      partNumber: "10-VAN",
      name: "Béc phun điều chỉnh góc 0-360° Rain Bird 10VAN (R=3m)",
      itemType: "PRODUCT",
      category: "SPRINKLER",
      brand: "Rain Bird",
      baseUom: "cái",
      standardCost: 42_000,
      listPrice: 65_000,
    },
  });

  const itemSwingJoint = await prisma.item.create({
    data: {
      sku: "FT-SJ-12",
      partNumber: "SA-61250",
      name: "Khớp nối mềm Swing Joint 15cm ren 1/2",
      itemType: "PRODUCT",
      category: "FITTING",
      brand: "Rain Bird",
      baseUom: "cái",
      standardCost: 38_000,
      listPrice: 55_000,
    },
  });

  const itemKitSpray = await prisma.item.create({
    data: {
      sku: "KIT-SPRAY-1804",
      name: "Bộ đầu tưới Spray 1804 + Béc 10VAN + Khớp nối mềm hoàn chỉnh",
      itemType: "KIT",
      category: "SPRINKLER",
      brand: "Rain Bird",
      baseUom: "bộ",
      standardCost: 195_000,
      listPrice: 285_000,
    },
  });

  await prisma.itemKitComponent.createMany({
    data: [
      {
        kitItemId: itemKitSpray.id,
        componentItemId: itemSprayBody.id,
        quantityPerKit: 1,
        uom: "cái",
      },
      {
        kitItemId: itemKitSpray.id,
        componentItemId: itemNozzle.id,
        quantityPerKit: 1,
        uom: "cái",
      },
      {
        kitItemId: itemKitSpray.id,
        componentItemId: itemSwingJoint.id,
        quantityPerKit: 1,
        uom: "cái",
      },
    ],
  });

  const itemPipeHdpe = await prisma.item.create({
    data: {
      sku: "PIPE-HDPE-32",
      name: "Ống HDPE Tiền Phong Ø32 PN10 (Đơn vị gốc: mét)",
      itemType: "PRODUCT",
      category: "PIPE",
      brand: "Tiền Phong",
      baseUom: "m",
      standardCost: 18_500,
      listPrice: 25_000,
    },
  });

  await prisma.itemUomConversion.create({
    data: {
      itemId: itemPipeHdpe.id,
      uomName: "Cuộn 200m",
      factorToBase: 200,
      isDefaultPurchase: true,
      isDefaultSale: false,
    },
  });

  const itemDripPipe = await prisma.item.create({
    data: {
      sku: "DRIP-NET-16",
      partNumber: "ARIES-16-2L",
      name: "Dây tưới nhỏ giọt bù áp Netafim Ø16 (1.6L/h, khoảng cách 30cm)",
      itemType: "PRODUCT",
      category: "DRIP",
      brand: "Netafim",
      baseUom: "m",
      standardCost: 9_200,
      listPrice: 13_500,
    },
  });

  await prisma.itemUomConversion.create({
    data: {
      itemId: itemDripPipe.id,
      uomName: "Cuộn 400m",
      factorToBase: 400,
      isDefaultPurchase: true,
      isDefaultSale: false,
    },
  });

  const itemHunterSub = await prisma.item.create({
    data: {
      sku: "HT-PSU04",
      partNumber: "PSU-04-10A",
      name: "Đầu tưới Pop-up Hunter PSU-04 kèm béc 10A (Mã thay thế tương đương)",
      itemType: "PRODUCT",
      category: "SPRINKLER",
      brand: "Hunter",
      baseUom: "cái",
      standardCost: 150_000,
      listPrice: 220_000,
    },
  });

  await prisma.itemSubstitute.create({
    data: {
      itemId: itemSprayBody.id,
      substituteItemId: itemHunterSub.id,
      equivalenceNote: "Tương đương pop-up 10cm, áp vận hành 2.1 bar",
    },
  });

  // 3. Projects (1 Cảnh quan đang thi công + 1 Nông nghiệp đang báo giá)
  const hcmProvince = provinces.find((p) => p.codename === "ho_chi_minh")!;
  const hcmCommune =
    communes.find((c) => c.provinceCode === hcmProvince.code && c.name.includes("Thảo Điền")) ??
    communes.find((c) => c.provinceCode === hcmProvince.code)!;
  const ldProvince = provinces.find((p) => p.codename === "lam_dong")!;
  const ldCommune =
    communes.find((c) => c.provinceCode === ldProvince.code && c.name.includes("Lộc Ngãi")) ??
    communes.find((c) => c.provinceCode === ldProvince.code)!;

  const prjVilla = await prisma.project.create({
    data: {
      code: "HCM-26-001",
      name: "Hệ thống Tưới Cảnh quan Biệt thự Holm Residences",
      customerId: custVilla.id,
      segment: "LANDSCAPE",
      status: "EXECUTING",
      siteAddress: "145 Nguyễn Văn Hưởng, Thảo Điền, TP. Thủ Đức",
      provinceCode: hcmProvince.code,
      communeCode: hcmCommune.code,
      addressDetail: "145 Nguyễn Văn Hưởng, Khu đô thị Thảo Điền",
      lat: 10.8038,
      lng: 106.7336,
      siteRadiusM: 500,
      totalAreaM2: 1850,
      pmName: "Nguyễn Minh Tuấn (CHT)",
      designEngineerName: "Trần Quốc Bảo (KS Thủy lực)",
      startDate: new Date("2026-12-01"),
      targetEndDate: new Date("2026-12-28"),
    },
  });

  const prjFarm = await prisma.project.create({
    data: {
      code: "LD-26-001",
      name: "Hệ thống Tưới béc bù áp & Châm phân Sầu riêng 3.5ha",
      customerId: custFarm.id,
      segment: "AGRICULTURE",
      status: "QUOTING",
      siteAddress: "Lô 12, Xã Lộc Ngãi, Bảo Lâm, Lâm Đồng",
      provinceCode: ldProvince.code,
      communeCode: ldCommune.code,
      addressDetail: "Lô 12, thôn Đắk Lao, xã Lộc Ngãi",
      lat: 11.548,
      lng: 107.808,
      siteRadiusM: 3000,
      totalAreaM2: 35_000,
      pmName: "Lê Hoàng Nam",
      designEngineerName: "Trần Quốc Bảo (KS Thủy lực)",
      startDate: new Date("2027-01-05"),
      targetEndDate: new Date("2027-02-15"),
    },
  });

  // 3B. Ví tạm ứng kỹ sư demo (PM + DESIGN) & 1 đề xuất tạm ứng chờ Giám đốc duyệt
  const pmUser = await prisma.user.findUniqueOrThrow({ where: { email: "pm@erpirr.vn" } });
  const designUser = await prisma.user.findUniqueOrThrow({ where: { email: "design@erpirr.vn" } });
  await prisma.engineerWallet.createMany({
    data: [
      { userId: pmUser.id, balance: 0, advanceLimit: 10_000_000 },
      { userId: designUser.id, balance: 0, advanceLimit: 5_000_000 },
    ],
  });
  const designWallet = await prisma.engineerWallet.findUniqueOrThrow({
    where: { userId: designUser.id },
  });
  await prisma.cashAdvanceRequest.create({
    data: {
      requestNo: "UT-2026-00001",
      walletId: designWallet.id,
      projectId: prjVilla.id,
      amount: 2_000_000,
      purpose: "Tạm ứng vật tư phụ & đi lại khảo sát công trình Holm",
      status: "PENDING",
    },
  });

  // 3C. Phân công thành viên theo công trình (ProjectMember) cho dữ liệu demo
  const [directorUser, salesUser, warehouseUser, accountingUser, omUser] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { email: "director@erpirr.vn" } }),
    prisma.user.findUniqueOrThrow({ where: { email: "sales@erpirr.vn" } }),
    prisma.user.findUniqueOrThrow({ where: { email: "warehouse@erpirr.vn" } }),
    prisma.user.findUniqueOrThrow({ where: { email: "accounting@erpirr.vn" } }),
    prisma.user.findUniqueOrThrow({ where: { email: "om@erpirr.vn" } }),
  ]);
  const memberSeed = [
    { userId: directorUser.id, roleInProject: "PM" },
    { userId: pmUser.id, roleInProject: "PM" },
    { userId: designUser.id, roleInProject: "DESIGN" },
    { userId: salesUser.id, roleInProject: "SALES" },
    { userId: warehouseUser.id, roleInProject: "WAREHOUSE" },
    { userId: accountingUser.id, roleInProject: "ACCOUNTANT" },
    { userId: omUser.id, roleInProject: "SUPERVISOR" },
  ];
  await prisma.projectMember.createMany({
    data: [prjVilla, prjFarm].flatMap((project) =>
      memberSeed.map((m) => ({
        projectId: project.id,
        userId: m.userId,
        roleInProject: m.roleInProject,
        note: "Phân công demo (seed)",
        addedBy: "Seed",
      }))
    ),
  });

  // 4. Warehouses & Stock
  const whMain = await prisma.warehouse.create({
    data: {
      code: "KHO-TONG",
      name: "Kho Tổng Thủ Đức",
      warehouseType: "MAIN",
    },
  });

  const whSiteVilla = await prisma.warehouse.create({
    data: {
      code: "KHO-PRJ01",
      name: "Kho Công trình Holm Residences",
      warehouseType: "SITE",
      projectId: prjVilla.id,
    },
  });

  await prisma.stockBalance.createMany({
    data: [
      { warehouseId: whMain.id, itemId: itemPump.id, onHandBaseQty: 4, reservedBaseQty: 1 },
      { warehouseId: whMain.id, itemId: itemController.id, onHandBaseQty: 6, reservedBaseQty: 1 },
      { warehouseId: whMain.id, itemId: itemValve.id, onHandBaseQty: 45, reservedBaseQty: 6 },
      { warehouseId: whMain.id, itemId: itemSprayBody.id, onHandBaseQty: 260, reservedBaseQty: 80 },
      { warehouseId: whMain.id, itemId: itemNozzle.id, onHandBaseQty: 300, reservedBaseQty: 80 },
      { warehouseId: whMain.id, itemId: itemSwingJoint.id, onHandBaseQty: 250, reservedBaseQty: 80 },
      { warehouseId: whMain.id, itemId: itemPipeHdpe.id, onHandBaseQty: 2400, reservedBaseQty: 600 },
      { warehouseId: whMain.id, itemId: itemDripPipe.id, onHandBaseQty: 3600, reservedBaseQty: 0 },
    ],
  });

  // 5. Surveys & Zones
  await prisma.siteSurvey.create({
    data: {
      projectId: prjVilla.id,
      surveyNo: "SUR-2026-001",
      waterSource: "TANK",
      staticPressureBar: 0.4,
      flowAvailableM3h: 14,
      powerSupply: "3P_380V",
      cropOrLandscape: "Cỏ Nhung Nhật, Cây bụi viền & Hàng cau cảnh",
      notes: "Bể ngầm 15m3 gần nhà xe; cần chôn sâu ống trục 35cm tránh xe vườn.",
    },
  });

  const [zone1, zone2, zone3] = await Promise.all([
    prisma.irrigationZone.create({
      data: {
        projectId: prjVilla.id,
        zoneCode: "Z01",
        zoneName: "Thảm cỏ Sân trước (Spray 1804)",
        areaM2: 650,
        emitterType: "SPRAY",
        designFlowM3h: 4.8,
        workingPressureBar: 2.1,
        valveSize: "Ø34",
        controllerStationNo: 1,
        scheduleNote: "05:30 sáng - 12 phút/ngày",
      },
    }),
    prisma.irrigationZone.create({
      data: {
        projectId: prjVilla.id,
        zoneCode: "Z02",
        zoneName: "Sân vườn Hồ bơi & Bụi cây (Nhỏ giọt)",
        areaM2: 520,
        emitterType: "DRIP_LINE",
        designFlowM3h: 2.2,
        workingPressureBar: 1.5,
        valveSize: "Ø34",
        controllerStationNo: 2,
        scheduleNote: "06:00 sáng - 25 phút/ngày",
      },
    }),
    prisma.irrigationZone.create({
      data: {
        projectId: prjFarm.id,
        zoneCode: "BLOCK-A",
        zoneName: "Lô A - Sầu riêng 6 năm tuổi (2.0 ha)",
        areaM2: 20_000,
        emitterType: "MICRO_SPRINKLER",
        designFlowM3h: 24.5,
        workingPressureBar: 2.4,
        valveSize: "Ø60",
        controllerStationNo: 1,
        scheduleNote: "Tưới + Châm phân 2 lần/tuần",
      },
    }),
  ]);

  // 6. BOQ Version & Sections & Lines (Holm Residences)
  const boqVilla = await prisma.boqVersion.create({
    data: {
      projectId: prjVilla.id,
      versionNo: 2,
      title: "BOQ Final (Chốt ký Hợp đồng)",
      status: "APPROVED",
      vatRate: 0.08,
      approvedBy: "Giám đốc - Phạm Anh Dũng",
      approvedAt: new Date("2026-11-28"),
    },
  });

  const [secPump, secPipe, secZone] = await Promise.all([
    prisma.boqSection.create({
      data: {
        boqVersionId: boqVilla.id,
        sortOrder: 1,
        sectionCode: "I",
        title: "Trạm Bơm & Tủ Điều Khiển Trung Tâm",
      },
    }),
    prisma.boqSection.create({
      data: {
        boqVersionId: boqVilla.id,
        sortOrder: 2,
        sectionCode: "II",
        title: "Đường Ống Trục Chính & Van Điện Từ",
      },
    }),
    prisma.boqSection.create({
      data: {
        boqVersionId: boqVilla.id,
        sortOrder: 3,
        sectionCode: "III",
        title: "Thiết Bị Đầu Tưới & Dây Nhỏ Giọt Theo Zone",
      },
    }),
  ]);

  const boqLinesData = [
    {
      boqVersionId: boqVilla.id,
      sectionId: secPump.id,
      itemId: itemPump.id,
      qty: 1,
      uom: "bộ",
      wastagePct: 0,
      effectiveQty: 1,
      unitCost: 14_500_000,
      unitSellPrice: 18_500_000,
      lineCost: 14_500_000,
      lineTotal: 18_500_000,
    },
    {
      boqVersionId: boqVilla.id,
      sectionId: secPump.id,
      itemId: itemController.id,
      qty: 1,
      uom: "bộ",
      wastagePct: 0,
      effectiveQty: 1,
      unitCost: 5_200_000,
      unitSellPrice: 7_200_000,
      lineCost: 5_200_000,
      lineTotal: 7_200_000,
    },
    {
      boqVersionId: boqVilla.id,
      sectionId: secPipe.id,
      itemId: itemPipeHdpe.id,
      qty: 600,
      uom: "m",
      wastagePct: 0.05,
      effectiveQty: 630,
      unitCost: 18_500,
      unitSellPrice: 28_000,
      lineCost: 11_655_000,
      lineTotal: 17_640_000,
    },
    {
      boqVersionId: boqVilla.id,
      sectionId: secPipe.id,
      zoneId: zone1.id,
      itemId: itemValve.id,
      qty: 6,
      uom: "cái",
      wastagePct: 0,
      effectiveQty: 6,
      unitCost: 920_000,
      unitSellPrice: 1_350_000,
      lineCost: 5_520_000,
      lineTotal: 8_100_000,
    },
    {
      boqVersionId: boqVilla.id,
      sectionId: secZone.id,
      zoneId: zone1.id,
      itemId: itemKitSpray.id,
      qty: 80,
      uom: "bộ",
      wastagePct: 0,
      effectiveQty: 80,
      unitCost: 195_000,
      unitSellPrice: 310_000,
      lineCost: 15_600_000,
      lineTotal: 24_800_000,
      kitSnapshotJson: JSON.stringify([
        { sku: "RB-1804", name: "Thân tưới 1804", qtyPerKit: 1, uom: "cái" },
        { sku: "RB-10VAN", name: "Béc 10VAN", qtyPerKit: 1, uom: "cái" },
        { sku: "FT-SJ-12", name: "Swing Joint 15cm", qtyPerKit: 1, uom: "cái" },
      ]),
    },
    {
      boqVersionId: boqVilla.id,
      sectionId: secZone.id,
      zoneId: zone2.id,
      itemId: itemDripPipe.id,
      qty: 400,
      uom: "m",
      wastagePct: 0.05,
      effectiveQty: 420,
      unitCost: 9_200,
      unitSellPrice: 15_000,
      lineCost: 3_864_000,
      lineTotal: 6_300_000,
    },
  ];

  await prisma.boqLine.createMany({ data: boqLinesData });

  const totalCost = boqLinesData.reduce((acc, l) => acc + l.lineCost, 0);
  const totalSell = boqLinesData.reduce((acc, l) => acc + l.lineTotal, 0);
  const vatAmount = Math.round(totalSell * 0.08);
  await prisma.boqVersion.update({
    where: { id: boqVilla.id },
    data: {
      totalCost,
      totalSellBeforeTax: totalSell,
      vatAmount,
      totalSellAfterTax: totalSell + vatAmount,
      marginPercent: Math.round(((totalSell - totalCost) / totalSell) * 1000) / 10,
    },
  });

  // 7. Contract, Variation Order, Project Budgets, Milestones
  const contractVilla = await prisma.contract.create({
    data: {
      contractNo: "HĐ-2026-001",
      projectId: prjVilla.id,
      approvedBoqVersionId: boqVilla.id,
      signedDate: new Date("2026-11-30"),
      originalValue: 165_000_000,
      currentValue: 183_500_000,
      retentionPct: 0.05,
      warrantyMonths: 24,
      status: "ACTIVE",
    },
  });

  await prisma.variationOrder.create({
    data: {
      voNo: "VO-2026-001",
      contractId: contractVilla.id,
      projectId: prjVilla.id,
      reason: "CLIENT_CHANGE",
      description: "Bổ sung tuyến tưới nhỏ giọt bồn hoa ban công tầng 2 & cảm biến mưa không dây",
      status: "APPROVED",
      costDelta: 11_200_000,
      sellDelta: 18_500_000,
      daysExtension: 3,
      approvedAt: new Date("2026-12-06"),
    },
  });

  await prisma.projectBudget.createMany({
    data: [
      { projectId: prjVilla.id, costCategory: "MATERIAL", baselineAmount: 65_000_000, voAdjustedAmount: 8_000_000, currentCapAmount: 73_000_000 },
      { projectId: prjVilla.id, costCategory: "INTERNAL_LABOR", baselineAmount: 18_000_000, voAdjustedAmount: 1_500_000, currentCapAmount: 19_500_000 },
      { projectId: prjVilla.id, costCategory: "CASUAL_LABOR", baselineAmount: 6_000_000, voAdjustedAmount: 0, currentCapAmount: 6_000_000 },
      { projectId: prjVilla.id, costCategory: "SUBCONTRACT", baselineAmount: 15_000_000, voAdjustedAmount: 1_200_000, currentCapAmount: 16_200_000 },
      { projectId: prjVilla.id, costCategory: "EQUIPMENT_RENTAL", baselineAmount: 4_500_000, voAdjustedAmount: 0, currentCapAmount: 4_500_000 },
      { projectId: prjVilla.id, costCategory: "SITE_OVERHEAD", baselineAmount: 4_000_000, voAdjustedAmount: 500_000, currentCapAmount: 4_500_000 },
    ],
  });

  const [ms1, ms2, ms3] = await Promise.all([
    prisma.paymentMilestone.create({
      data: {
        contractId: contractVilla.id,
        sequenceNo: 1,
        milestoneName: "Đợt 1: Tạm ứng ký Hợp đồng",
        percentage: 30,
        amount: 49_500_000,
        triggerCondition: "ON_SIGN",
        status: "PAID",
      },
    }),
    prisma.paymentMilestone.create({
      data: {
        contractId: contractVilla.id,
        sequenceNo: 2,
        milestoneName: "Đợt 2: Tập kết vật tư & Thử áp đường ống",
        percentage: 40,
        amount: 66_000_000,
        triggerCondition: "ON_PRESSURE_TEST",
        status: "INVOICED",
      },
    }),
    prisma.paymentMilestone.create({
      data: {
        contractId: contractVilla.id,
        sequenceNo: 3,
        milestoneName: "Đợt 3: Nghiệm thu chạy thử & Bàn giao (giữ 5% BH)",
        percentage: 25,
        amount: 41_250_000,
        triggerCondition: "ON_HANDOVER",
        status: "PENDING",
      },
    }),
  ]);

  // 8. Stock Movements (Xuất kho cuộn + Thu hồi cuộn dở)
  const moveIssue = await prisma.stockMovement.create({
    data: {
      docNo: "XK-2026-0012",
      movementType: "ISSUE_PROJECT",
      fromWarehouseId: whMain.id,
      toWarehouseId: whSiteVilla.id,
      projectId: prjVilla.id,
      referenceDocNo: "BOQ-V2",
      createdBy: "Phạm Thị Lan (Thủ kho)",
      postedAt: new Date("2026-12-03"),
      notes: "Xuất ống HDPE 3 cuộn (600m) + 80 bộ Kit Spray (rã từ 3 mã) + Bơm + Tủ",
    },
  });

  await prisma.stockMovementLine.createMany({
    data: [
      { movementId: moveIssue.id, itemId: itemPump.id, inputQty: 1, inputUom: "bộ", baseQty: 1, unitCostAtPosting: 14_500_000, totalCost: 14_500_000 },
      { movementId: moveIssue.id, itemId: itemController.id, inputQty: 1, inputUom: "bộ", baseQty: 1, unitCostAtPosting: 5_200_000, totalCost: 5_200_000 },
      { movementId: moveIssue.id, itemId: itemValve.id, inputQty: 6, inputUom: "cái", baseQty: 6, unitCostAtPosting: 920_000, totalCost: 5_520_000 },
      { movementId: moveIssue.id, itemId: itemPipeHdpe.id, inputQty: 3, inputUom: "Cuộn 200m", baseQty: 600, unitCostAtPosting: 18_500, totalCost: 11_100_000 },
      { movementId: moveIssue.id, itemId: itemSprayBody.id, inputQty: 80, inputUom: "cái", baseQty: 80, unitCostAtPosting: 115_000, totalCost: 9_200_000 },
      { movementId: moveIssue.id, itemId: itemNozzle.id, inputQty: 80, inputUom: "cái", baseQty: 80, unitCostAtPosting: 42_000, totalCost: 3_360_000 },
      { movementId: moveIssue.id, itemId: itemSwingJoint.id, inputQty: 80, inputUom: "cái", baseQty: 80, unitCostAtPosting: 38_000, totalCost: 3_040_000 },
      { movementId: moveIssue.id, itemId: itemDripPipe.id, inputQty: 1, inputUom: "Cuộn 400m", baseQty: 400, unitCostAtPosting: 9_200, totalCost: 3_680_000 },
    ],
  });

  // Hoàn trả ống HDPE dư (45m thừa từ công trình về kho tổng -> trừ ngược chi phí P&L)
  const moveReturn = await prisma.stockMovement.create({
    data: {
      docNo: "TH-2026-0003",
      movementType: "RETURN_PROJECT",
      fromWarehouseId: whSiteVilla.id,
      toWarehouseId: whMain.id,
      projectId: prjVilla.id,
      createdBy: "Nguyễn Minh Tuấn (CHT)",
      postedAt: new Date("2026-12-10"),
      notes: "Thu hồi 45m ống HDPE Ø32 cắt dở còn nguyên cuộn tốt về Kho Tổng",
    },
  });

  await prisma.stockMovementLine.create({
    data: {
      movementId: moveReturn.id,
      itemId: itemPipeHdpe.id,
      inputQty: 45,
      inputUom: "m",
      baseQty: 45,
      unitCostAtPosting: 18_500,
      totalCost: 832_500,
    },
  });

  // 9. Work Catalog, Tasks, Daily Site Reports (DSR), Workers, Timesheets, Subcontractors
  const [wiTrench, wiPipe, wiSprinkler, wiPressure] = await Promise.all([
    prisma.workItemCatalog.create({ data: { code: "CT-DAO", name: "Đào rãnh & Sửa đáy rãnh chôn ống", uom: "m", defaultPieceRate: 18_000, normManHours: 0.15 } }),
    prisma.workItemCatalog.create({ data: { code: "CT-ONG", name: "Rải & Nối ống HDPE trục/nhánh", uom: "m", defaultPieceRate: 12_000, normManHours: 0.1 } }),
    prisma.workItemCatalog.create({ data: { code: "CT-BEC", name: "Lắp bộ đầu tưới Spray / Rotor & Cân chỉnh", uom: "bộ", defaultPieceRate: 35_000, normManHours: 0.25 } }),
    prisma.workItemCatalog.create({ data: { code: "CT-AP", name: "Thử áp đường ống (Pressure Test 6-8 bar)", uom: "tuyến", defaultPieceRate: 250_000, normManHours: 1.5 } }),
  ]);

  const [taskTrench, taskPipe, taskSprinkler] = await Promise.all([
    prisma.projectTask.create({
      data: {
        projectId: prjVilla.id,
        zoneId: zone1.id,
        phaseCode: "P2_MAIN_PUMP",
        title: "Đào rãnh & Đi ống trục chính HDPE Ø32",
        targetQty: 560,
        completedQty: 480,
        uom: "m",
        progressPct: 85.7,
        status: "IN_PROGRESS",
      },
    }),
    prisma.projectTask.create({
      data: {
        projectId: prjVilla.id,
        zoneId: zone2.id,
        phaseCode: "P3_LATERAL_VALVE",
        title: "Lắp cụm 6 van điện từ & Rải dây nhỏ giọt",
        targetQty: 400,
        completedQty: 320,
        uom: "m",
        progressPct: 80,
        status: "IN_PROGRESS",
      },
    }),
    prisma.projectTask.create({
      data: {
        projectId: prjVilla.id,
        zoneId: zone1.id,
        phaseCode: "P5_EMITTER_CTRL",
        title: "Lắp đặt 80 bộ đầu tưới Spray 1804 Zone 01",
        targetQty: 80,
        completedQty: 52,
        uom: "bộ",
        progressPct: 65,
        status: "IN_PROGRESS",
      },
    }),
  ]);

  const [wTech1, wTech2, wCasual1] = await Promise.all([
    prisma.worker.create({
      data: {
        code: "NV-01",
        fullName: "Nguyễn Minh Tuấn",
        workerType: "INTERNAL_TECH",
        skillLevel: "LEAD",
        phone: "0909 221 334",
        monthlyBaseSalary: 15_600_000,
        defaultSiteAllowance: 120_000,
      },
    }),
    prisma.worker.create({
      data: {
        code: "NV-02",
        fullName: "Lê Văn Hải",
        workerType: "INTERNAL_TECH",
        skillLevel: "WORKER",
        phone: "0937 884 119",
        monthlyBaseSalary: 11_700_000,
        defaultSiteAllowance: 100_000,
      },
    }),
    prisma.worker.create({
      data: {
        code: "CN-01",
        fullName: "Trần Văn Bảy (Công nhật đào rãnh)",
        workerType: "DAILY_CASUAL",
        skillLevel: "HELPER",
        phone: "0972 441 908",
        dailyWageRate: 420_000,
        defaultSiteAllowance: 50_000,
      },
    }),
  ]);

  const subExcavation = await prisma.subcontractor.create({
    data: {
      code: "TP-01",
      name: "Tổ Khoán Thi Công Cơ Điện Anh Tư",
      specialty: "EXCAVATION",
      phone: "0913 778 990",
      bankAccount: "Vietcombank - 0071000889911",
    },
  });

  const subOrder = await prisma.subcontractOrder.create({
    data: {
      orderNo: "GK-2026-001",
      projectId: prjVilla.id,
      subcontractorId: subExcavation.id,
      scopeDescription: "Khoán đào rãnh & lấp đất hoàn trả thảm cỏ + lắp ống trục",
      pricingMode: "UNIT_RATE",
      contractAmount: 15_000_000,
      status: "ACTIVE",
    },
  });

  const dsr1 = await prisma.dailySiteReport.create({
    data: {
      reportNo: "DSR-2026-1210",
      projectId: prjVilla.id,
      reportDate: new Date("2026-12-10"),
      weatherAm: "SUNNY",
      weatherPm: "CLOUDY",
      totalWorkers: 5,
      equipmentUsageJson: JSON.stringify([
        { machine: "Máy đào mini Kubota 1.5 tấn", shifts: 1, unitCost: 1_800_000 },
        { machine: "Máy hàn nhiệt HDPE", shifts: 1, unitCost: 250_000 },
      ]),
      issuesBlockers: "Khu vực cổng phụ tổng thầu đang đổ bê tông lề, dời lắp 12 đầu tưới sang ngày 12/12.",
      status: "APPROVED",
      createdBy: "Nguyễn Minh Tuấn (CHT)",
    },
  });

  const dsr2 = await prisma.dailySiteReport.create({
    data: {
      reportNo: "DSR-2026-1211",
      projectId: prjVilla.id,
      reportDate: new Date("2026-12-11"),
      weatherAm: "SUNNY",
      weatherPm: "RAIN",
      totalWorkers: 4,
      equipmentUsageJson: JSON.stringify([
        { machine: "Bơm thử áp thủy lực", shifts: 1, unitCost: 300_000 },
      ]),
      issuesBlockers: "Chiều 15h30 mưa lớn, tạm ngưng đấu tủ điều khiển ngoài trời.",
      status: "APPROVED",
      createdBy: "Nguyễn Minh Tuấn (CHT)",
    },
  });

  await prisma.dailyWorkLog.createMany({
    data: [
      {
        dsrId: dsr1.id,
        projectId: prjVilla.id,
        taskId: taskTrench.id,
        zoneId: zone1.id,
        workItemId: wiTrench.id,
        subcontractorId: subExcavation.id,
        workTitle: "Đào rãnh & lấp ống trục chính Zone 01",
        qtyDoneToday: 185,
        uom: "m",
        workStatus: "READY_FOR_WIR",
        notes: "Đã đạt độ sâu 35cm, lót cát mịn đáy rãnh.",
      },
      {
        dsrId: dsr1.id,
        projectId: prjVilla.id,
        taskId: taskPipe.id,
        zoneId: zone2.id,
        workItemId: wiPipe.id,
        workTitle: "Rải ống nhỏ giọt Netafim bụi cây khu hồ bơi",
        qtyDoneToday: 160,
        uom: "m",
        workStatus: "IN_PROGRESS",
      },
      {
        dsrId: dsr2.id,
        projectId: prjVilla.id,
        taskId: taskSprinkler.id,
        zoneId: zone1.id,
        workItemId: wiSprinkler.id,
        workTitle: "Lắp đặt & cân chỉnh 32 bộ đầu tưới 1804 + 10VAN",
        qtyDoneToday: 32,
        uom: "bộ",
        workStatus: "IN_PROGRESS",
      },
    ],
  });

  // Timesheets linked to DSR -> Project Labor Cost
  const tsEntries = [
    {
      dsrId: dsr1.id,
      projectId: prjVilla.id,
      workerId: wTech1.id,
      workDate: new Date("2026-12-10"),
      workUnits: 1.0,
      overtimeHours: 2.0,
      siteAllowanceAmount: 120_000,
      computedLaborCost: calculateLaborDayCost({
        workerType: "INTERNAL_TECH",
        monthlyBaseSalary: 15_600_000,
        dailyWageRate: 0,
        workUnits: 1.0,
        overtimeHours: 2.0,
        siteAllowanceAmount: 120_000,
      }),
      assignedWorkNote: "Giám sát đào rãnh, đấu nối 6 van điện từ",
      approvedBy: "Nguyễn Minh Tuấn",
    },
    {
      dsrId: dsr1.id,
      projectId: prjVilla.id,
      workerId: wTech2.id,
      workDate: new Date("2026-12-10"),
      workUnits: 1.0,
      overtimeHours: 1.5,
      siteAllowanceAmount: 100_000,
      computedLaborCost: calculateLaborDayCost({
        workerType: "INTERNAL_TECH",
        monthlyBaseSalary: 11_700_000,
        dailyWageRate: 0,
        workUnits: 1.0,
        overtimeHours: 1.5,
        siteAllowanceAmount: 100_000,
      }),
      assignedWorkNote: "Hàn ống HDPE & rải dây nhỏ giọt Zone 02",
      approvedBy: "Nguyễn Minh Tuấn",
    },
    {
      dsrId: dsr1.id,
      projectId: prjVilla.id,
      workerId: wCasual1.id,
      workDate: new Date("2026-12-10"),
      workUnits: 1.0,
      overtimeHours: 0,
      siteAllowanceAmount: 50_000,
      computedLaborCost: calculateLaborDayCost({
        workerType: "DAILY_CASUAL",
        monthlyBaseSalary: 0,
        dailyWageRate: 420_000,
        workUnits: 1.0,
        overtimeHours: 0,
        siteAllowanceAmount: 50_000,
      }),
      assignedWorkNote: "Phụ đào & dọn xà bần tuyến ống",
      approvedBy: "Nguyễn Minh Tuấn",
    },
    {
      dsrId: dsr2.id,
      projectId: prjVilla.id,
      workerId: wTech1.id,
      workDate: new Date("2026-12-11"),
      workUnits: 1.0,
      overtimeHours: 0,
      siteAllowanceAmount: 120_000,
      computedLaborCost: calculateLaborDayCost({
        workerType: "INTERNAL_TECH",
        monthlyBaseSalary: 15_600_000,
        dailyWageRate: 0,
        workUnits: 1.0,
        overtimeHours: 0,
        siteAllowanceAmount: 120_000,
      }),
      assignedWorkNote: "Thử áp tuyến ống chính Zone 01",
      approvedBy: "Nguyễn Minh Tuấn",
    },
    {
      dsrId: dsr2.id,
      projectId: prjVilla.id,
      workerId: wCasual1.id,
      workDate: new Date("2026-12-11"),
      workUnits: 0.5,
      overtimeHours: 0,
      siteAllowanceAmount: 50_000,
      computedLaborCost: calculateLaborDayCost({
        workerType: "DAILY_CASUAL",
        monthlyBaseSalary: 0,
        dailyWageRate: 420_000,
        workUnits: 0.5,
        overtimeHours: 0,
        siteAllowanceAmount: 50_000,
      }),
      assignedWorkNote: "Nghỉ buổi chiều do mưa lớn",
      approvedBy: "Nguyễn Minh Tuấn",
    },
  ];
  await prisma.laborTimesheet.createMany({ data: tsEntries });

  await prisma.laborAdvanceSettlement.create({
    data: {
      docNo: "TU-2026-004",
      projectId: prjVilla.id,
      workerId: wCasual1.id,
      txType: "ADVANCE",
      grossAmount: 500_000,
      deductedAdvanceAmount: 0,
      netPayableAmount: 500_000,
      status: "PAID",
      paidAt: new Date("2026-12-09"),
    },
  });

  await prisma.subcontractProgress.create({
    data: {
      subcontractOrderId: subOrder.id,
      periodNo: 1,
      linkedWorkLogsQty: 480,
      workDonePct: 60,
      certifiedAmount: 9_000_000,
      retentionHeldAmount: 450_000,
      netPayableAmount: 8_550_000,
      approvedBy: "Nguyễn Minh Tuấn (CHT)",
    },
  });

  // 10. QA/QC MEPF Forms (Submittal, MIR, WIR, Pressure Test)
  await prisma.qaqcForm.createMany({
    data: [
      {
        formNo: "SUB-2026-001",
        projectId: prjVilla.id,
        formType: "SUBMITTAL",
        title: "Trình duyệt Catalogue & CO/CQ Bơm Pedrollo, Van & Đầu tưới Rain Bird",
        status: "APPROVED",
        signedByClientName: "KTS. Trần Hữu Phước (TVGS)",
        signedAt: new Date("2026-12-02"),
      },
      {
        formNo: "WIR-2026-004",
        projectId: prjVilla.id,
        zoneId: zone1.id,
        formType: "WIR",
        title: "Nghiệm thu đào rãnh & đặt ống ngầm HDPE Ø32 trước lấp đất Zone 01",
        status: "APPROVED",
        signedByClientName: "KTS. Trần Hữu Phước (TVGS)",
        signedAt: new Date("2026-12-10"),
      },
      {
        formNo: "PT-2026-002",
        projectId: prjVilla.id,
        zoneId: zone1.id,
        formType: "PRESSURE_TEST",
        title: "Biên bản Thử áp đường ống chính & nhánh Zone 01 (7.5 bar / 60 phút)",
        status: "APPROVED",
        formPayloadJson: JSON.stringify({
          pipeLine: "Tuyến chính Trạm bơm -> Cụm van Z01/Z02",
          material: "HDPE Tiền Phong Ø32 PN10",
          testPressureBar: 7.5,
          durationMinutes: 60,
          pressureDropBar: 0.1,
          result: "ĐẠT (Không rò rỉ mối hàn)",
        }),
        signedByClientName: "KTS. Trần Hữu Phước (TVGS)",
        signedAt: new Date("2026-12-11"),
      },
    ],
  });

  // 11. Site Expenses, IPC Invoices & Cashflow Payments
  await prisma.projectExpense.createMany({
    data: [
      {
        expenseNo: "CP-2026-008",
        projectId: prjVilla.id,
        dsrId: dsr1.id,
        submittedBy: "Nguyễn Minh Tuấn",
        expenseCategory: "EQUIPMENT_RENTAL",
        description: "Thuê máy đào mini Kubota 1 ca + máy hàn HDPE (từ DSR-1210)",
        amount: 2_050_000,
        expenseDate: new Date("2026-12-10"),
        status: "PAID",
        approvedBy: "Kế toán trưởng",
      },
      {
        expenseNo: "CP-2026-009",
        projectId: prjVilla.id,
        dsrId: dsr2.id,
        submittedBy: "Nguyễn Minh Tuấn",
        expenseCategory: "LOCAL_PURCHASE",
        description: "Mua bổ sung băng tan, keo dán PVC & cát lấp đáy rãnh tại công trình",
        amount: 850_000,
        expenseDate: new Date("2026-12-11"),
        status: "APPROVED",
        approvedBy: "Kế toán trưởng",
      },
    ],
  });

  await prisma.invoiceIpc.createMany({
    data: [
      {
        ipcNo: "IPC-2026-001",
        projectId: prjVilla.id,
        contractId: contractVilla.id,
        milestoneId: ms1.id,
        grossAmount: 49_500_000,
        retentionDeducted: 0,
        previousBilledAmount: 0,
        netPayableAmount: 49_500_000,
        status: "PAID",
      },
      {
        ipcNo: "IPC-2026-002",
        projectId: prjVilla.id,
        contractId: contractVilla.id,
        milestoneId: ms2.id,
        grossAmount: 66_000_000,
        retentionDeducted: 3_300_000,
        previousBilledAmount: 49_500_000,
        netPayableAmount: 62_700_000,
        status: "INVOICED",
      },
    ],
  });

  await prisma.payment.createMany({
    data: [
      {
        paymentNo: "PT-2026-001",
        direction: "INBOUND_AR",
        projectId: prjVilla.id,
        targetType: "CUSTOMER",
        targetName: custVilla.name,
        referenceDocNo: "IPC-2026-001",
        amount: 49_500_000,
        paymentDate: new Date("2026-12-01"),
        notes: "Thu tạm ứng 30% Đợt 1",
      },
      {
        paymentNo: "PT-2026-002",
        direction: "INBOUND_AR",
        projectId: prjVilla.id,
        targetType: "CUSTOMER",
        targetName: custVilla.name,
        referenceDocNo: "IPC-2026-002",
        amount: 40_000_000,
        paymentDate: new Date("2026-12-11"),
        notes: "Khách thanh toán trước 40tr Đợt 2 sau thử áp",
      },
      {
        paymentNo: "PC-2026-001",
        direction: "OUTBOUND_AP",
        projectId: prjVilla.id,
        targetType: "SUPPLIER",
        targetName: supRainBird.name,
        referenceDocNo: "XK-2026-0012",
        amount: 45_000_000,
        paymentDate: new Date("2026-12-04"),
        notes: "Thanh toán lô thiết bị Rain Bird & Bơm Pedrollo",
      },
      {
        paymentNo: "PC-2026-002",
        direction: "OUTBOUND_AP",
        projectId: prjVilla.id,
        targetType: "SUBCONTRACTOR",
        targetName: subExcavation.name,
        referenceDocNo: "GK-2026-001",
        amount: 8_550_000,
        paymentDate: new Date("2026-12-11"),
        notes: "Thanh toán đợt 1 tổ khoán đào rãnh",
      },
      {
        paymentNo: "PC-2026-003",
        direction: "OUTBOUND_AP",
        projectId: prjVilla.id,
        targetType: "EXPENSE_CLAIM",
        targetName: "Nguyễn Minh Tuấn",
        referenceDocNo: "CP-2026-008",
        amount: 2_050_000,
        paymentDate: new Date("2026-12-10"),
        notes: "Chi thuê máy đào mini + máy hàn",
      },
      {
        paymentNo: "PC-2026-004",
        direction: "OUTBOUND_AP",
        projectId: prjVilla.id,
        targetType: "WORKER",
        targetName: wCasual1.fullName,
        referenceDocNo: "TU-2026-004",
        amount: 500_000,
        paymentDate: new Date("2026-12-09"),
        notes: "Tạm ứng công nhật tuần 1",
      },
    ],
  });

  // Warranty record (cho công trình bảo dưỡng mẫu / Farm demo)
  await prisma.warrantyRecord.create({
    data: {
      projectId: prjVilla.id,
      contractId: contractVilla.id,
      startDate: new Date("2026-12-28"),
      endDate: new Date("2028-12-28"),
      maintenanceFrequency: "QUARTERLY",
      nextPmDate: new Date("2027-03-28"),
    },
  });

  console.log("Seeding completed successfully!");
}

main()
  .catch((err) => {
    console.error("Seed error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
