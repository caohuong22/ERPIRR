import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

/**
 * Xoá dữ liệu demo do `prisma/seed.ts` sinh ra nhưng GIỮ LẠI:
 *  - Tài khoản người dùng (User)
 *  - Địa giới hành chính VN (Province / Commune / OldAlias)
 *  - Danh mục thu chi & mẫu nội dung chi cho ví kỹ sư (CashCategory / ExpenseContentTemplate)
 *  - Kho loại MAIN (Kho Tổng) để tiếp tục nhập/xuất kho
 *  - Mọi dự án / khách hàng do người dùng tự tạo (không phải mã demo của seed)
 *  - AuditLog & DocSequence gắn với dự án được giữ lại
 */
const DEMO_PROJECT_CODES = ["HCM-26-001", "LD-26-001"];
const DEMO_CUSTOMER_CODES = ["KH-001", "KH-002"];

async function main() {
  const deleted: Record<string, number> = {};
  const keptCustomers: Array<{ code: string; name: string }> = [];
  const keptProjects: Array<{ code: string; name: string }> = [];
  let mainWarehouseName = "";
  let createdMainWarehouse = false;

  await prisma.$transaction(
    async (tx) => {
      const demoProjects = await tx.project.findMany({
        where: { code: { in: DEMO_PROJECT_CODES } },
        select: { id: true },
      });
      const demoProjectIds = demoProjects.map((p) => p.id);

      const projectsToKeep = await tx.project.findMany({
        where: { id: { notIn: demoProjectIds } },
        select: { id: true, code: true, name: true },
      });
      const keptProjectIds = projectsToKeep.map((p) => p.id);
      keptProjects.push(...projectsToKeep.map((p) => ({ code: p.code, name: p.name })));

      const customersToKeep = await tx.customer.findMany({
        where: {
          OR: [
            { code: { notIn: DEMO_CUSTOMER_CODES } },
            // Khách hàng demo nhưng đang được dự án của người dùng tham chiếu → phải giữ
            { projects: { some: { id: { in: keptProjectIds } } } },
          ],
        },
        select: { id: true, code: true, name: true },
      });
      const keptCustomerIds = customersToKeep.map((c) => c.id);
      keptCustomers.push(...customersToKeep.map((c) => ({ code: c.code, name: c.name })));

      const steps: Array<[string, () => Promise<{ count: number }>]> = [
        ["IdempotencyKey", () => tx.idempotencyKey.deleteMany()],
        ["PayrollLock", () => tx.payrollLock.deleteMany()],
        ["Comment", () => tx.comment.deleteMany()],
        ["SavedView", () => tx.savedView.deleteMany()],
        ["ServiceTicket", () => tx.serviceTicket.deleteMany()],
        ["WarrantyRecord", () => tx.warrantyRecord.deleteMany()],
        ["WalletTransaction", () => tx.walletTransaction.deleteMany()],
        ["WalletTransfer", () => tx.walletTransfer.deleteMany()],
        ["ExpenseClaim", () => tx.expenseClaim.deleteMany()],
        ["CashAdvanceRequest", () => tx.cashAdvanceRequest.deleteMany()],
        ["EngineerWallet", () => tx.engineerWallet.deleteMany()],
        ["ProjectExpense", () => tx.projectExpense.deleteMany()],
        ["Payment", () => tx.payment.deleteMany()],
        ["InvoiceIpc", () => tx.invoiceIpc.deleteMany()],
        ["QaqcForm", () => tx.qaqcForm.deleteMany()],
        ["SubcontractProgress", () => tx.subcontractProgress.deleteMany()],
        ["SubcontractOrder", () => tx.subcontractOrder.deleteMany()],
        ["LaborTimesheet", () => tx.laborTimesheet.deleteMany()],
        ["LaborAdvanceSettlement", () => tx.laborAdvanceSettlement.deleteMany()],
        ["DailyWorkLog", () => tx.dailyWorkLog.deleteMany()],
        ["DailySiteReport", () => tx.dailySiteReport.deleteMany()],
        ["ProjectTask", () => tx.projectTask.deleteMany()],
        ["WorkItemCatalog", () => tx.workItemCatalog.deleteMany()],
        ["Subcontractor", () => tx.subcontractor.deleteMany()],
        ["Worker", () => tx.worker.deleteMany()],
        ["StockMovementLine", () => tx.stockMovementLine.deleteMany()],
        ["StockMovement", () => tx.stockMovement.deleteMany()],
        ["StockBalance", () => tx.stockBalance.deleteMany()],
        ["PurchaseOrderLine", () => tx.purchaseOrderLine.deleteMany()],
        ["SupplierPayment", () => tx.supplierPayment.deleteMany()],
        ["PurchaseInvoice", () => tx.purchaseInvoice.deleteMany()],
        ["PurchaseOrder", () => tx.purchaseOrder.deleteMany()],
        ["MaterialRequestLine", () => tx.materialRequestLine.deleteMany()],
        ["MaterialRequest", () => tx.materialRequest.deleteMany()],
        ["PaymentMilestone", () => tx.paymentMilestone.deleteMany()],
        ["VariationOrderLine", () => tx.variationOrderLine.deleteMany()],
        ["VariationOrder", () => tx.variationOrder.deleteMany()],
        ["ProjectBudget", () => tx.projectBudget.deleteMany()],
        ["Contract", () => tx.contract.deleteMany()],
        ["BoqLine", () => tx.boqLine.deleteMany()],
        ["BoqSection", () => tx.boqSection.deleteMany()],
        ["BoqVersion", () => tx.boqVersion.deleteMany()],
        ["IrrigationZone", () => tx.irrigationZone.deleteMany()],
        ["SiteSurvey", () => tx.siteSurvey.deleteMany()],
        [
          "Warehouse (công trình)",
          () => tx.warehouse.deleteMany({ where: { warehouseType: { not: "MAIN" } } }),
        ],
        ["Project (demo)", () => tx.project.deleteMany({ where: { id: { in: demoProjectIds } } })],
        [
          "ProjectMember (demo)",
          () =>
            keptProjectIds.length > 0
              ? tx.projectMember.deleteMany({ where: { projectId: { notIn: keptProjectIds } } })
              : tx.projectMember.deleteMany(),
        ],
        ["ItemSubstitute", () => tx.itemSubstitute.deleteMany()],
        ["ItemKitComponent", () => tx.itemKitComponent.deleteMany()],
        ["ItemUomConversion", () => tx.itemUomConversion.deleteMany()],
        ["Item", () => tx.item.deleteMany()],
        ["Supplier", () => tx.supplier.deleteMany()],
        [
          "Customer (demo)",
          () =>
            tx.customer.deleteMany({
              where: { code: { in: DEMO_CUSTOMER_CODES }, id: { notIn: keptCustomerIds } },
            }),
        ],
      ];

      for (const [name, run] of steps) {
        const res = await run();
        if (res.count > 0) deleted[name] = res.count;
      }

      // AuditLog: chỉ giữ log gắn với các dự án còn lại (projectId có thể NULL nên phải lọc theo id tường minh)
      const keptAuditLogs = await tx.auditLog.findMany({
        where: {
          OR: [
            { entityType: "PROJECT", entityId: { in: keptProjectIds } },
            { projectId: { in: keptProjectIds } },
          ],
        },
        select: { id: true },
      });
      const keptAuditIds = keptAuditLogs.map((a) => a.id);
      const auditDeleted = await tx.auditLog.deleteMany({
        where: { id: { notIn: keptAuditIds } },
      });
      if (auditDeleted.count > 0) deleted["AuditLog (demo)"] = auditDeleted.count;

      // Giữ bộ đếm cho khách hàng (KH-xxx) và mã dự án của các dự án còn lại
      const keptSeqKeys = new Set<string>(["KH"]);
      for (const p of projectsToKeep) {
        const match = p.code.match(/^([A-Z]+)-(\d{2})-/);
        if (match) keptSeqKeys.add(`PRJ-${match[1]}-${match[2]}`);
      }
      const seq = await tx.docSequence.deleteMany({
        where: { key: { notIn: Array.from(keptSeqKeys) } },
      });
      if (seq.count > 0) deleted["DocSequence"] = seq.count;

      // Đảm bảo luôn có 1 Kho Tổng (MAIN) để nhập/xuất kho
      let mainWh = await tx.warehouse.findFirst({ where: { warehouseType: "MAIN" } });
      if (!mainWh) {
        mainWh = await tx.warehouse.create({
          data: { code: "KHO-TONG", name: "Kho Tổng", warehouseType: "MAIN" },
        });
        createdMainWarehouse = true;
      } else if (mainWh.name === "Kho Tổng Thủ Đức") {
        mainWh = await tx.warehouse.update({
          where: { id: mainWh.id },
          data: { name: "Kho Tổng" },
        });
      }
      mainWarehouseName = `${mainWh.code} — ${mainWh.name}`;
    },
    { timeout: 60_000 }
  );

  console.log("\n=== Đã xoá dữ liệu demo ===");
  for (const [name, count] of Object.entries(deleted)) {
    console.log(`  - ${name}: ${count}`);
  }

  const [users, provinces, communes, categories, templates, customers, projects, warehouses] =
    await Promise.all([
      prisma.user.count(),
      prisma.province.count(),
      prisma.commune.count(),
      prisma.cashCategory.count(),
      prisma.expenseContentTemplate.count(),
      prisma.customer.count(),
      prisma.project.count(),
      prisma.warehouse.findMany({ select: { code: true, name: true, warehouseType: true } }),
    ]);

  console.log("\n=== Dữ liệu giữ lại ===");
  console.log(`  - Tài khoản đăng nhập: ${users}`);
  console.log(`  - Địa giới: ${provinces} tỉnh/TP, ${communes} xã/phường`);
  console.log(`  - Danh mục thu chi: ${categories} nhóm, ${templates} mẫu nội dung chi`);
  console.log(`  - Khách hàng còn lại (${customers}): ${keptCustomers.map((c) => `${c.code} ${c.name}`).join("; ") || "—"}`);
  console.log(`  - Dự án còn lại (${projects}): ${keptProjects.map((p) => `${p.code} ${p.name}`).join("; ") || "—"}`);
  console.log(`  - Kho: ${warehouses.map((w) => `${w.code} ${w.name} (${w.warehouseType})`).join("; ")}${createdMainWarehouse ? " [đã tạo Kho Tổng mới]" : ""}`);
  console.log(`  - Kho Tổng sử dụng: ${mainWarehouseName}`);
}

main()
  .catch((error) => {
    console.error("Xoá dữ liệu demo thất bại:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
