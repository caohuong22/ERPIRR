import { computeProjectBoqAllowance, type ProjectBoqAllowance } from "@/lib/boq";
import { getAveragePurchaseCosts } from "@/lib/costing";
import { prisma } from "@/lib/db";
import { isProjectScopeExempt } from "@/lib/project-access";
import { explodeBoqMaterialTakeoff } from "@/lib/domain/irrigation-math";
import {
  computeProjectFinancialSummary,
  type ProjectFinancialSummary,
} from "@/lib/domain/project-finance";

export interface ProjectOverviewRow {
  id: string;
  code: string;
  name: string;
  customerId: string;
  customerName: string;
  segment: string;
  status: string;
  totalAreaM2: number;
  pmName: string | null;
  designEngineerName: string | null;
  provinceCode: number | null;
  provinceName: string | null;
  communeCode: number | null;
  communeName: string | null;
  siteAddress: string | null;
  addressDetail: string | null;
  lat: number | null;
  lng: number | null;
  siteRadiusM: number;
  startDate: string | null;
  targetEndDate: string | null;
  createdAt: string;
  avgProgressPct: number;
  finance: ProjectFinancialSummary;
}

async function buildProjectFinanceSummaries(
  projectIds: string[]
): Promise<Map<string, ProjectFinancialSummary>> {
  const result = new Map<string, ProjectFinancialSummary>();
  if (projectIds.length === 0) return result;

  const projectFilter = { projectId: { in: projectIds } };
  const [
    contracts,
    approvedVos,
    stockMovements,
    timesheets,
    subcontracts,
    expenses,
    payments,
    budgets,
    purchaseOrders,
    payrollRecords,
  ] = await Promise.all([
    prisma.contract.findMany({
      where: { ...projectFilter, status: { not: "TERMINATED" } },
    }),
    prisma.variationOrder.findMany({
      where: { ...projectFilter, status: "APPROVED" },
    }),
    prisma.stockMovement.findMany({
      where: { ...projectFilter, status: "POSTED" },
      include: { lines: true },
    }),
    prisma.laborTimesheet.findMany({
      // Chỉ tính lương đã được duyệt: phiếu có DSR phải ở trạng thái APPROVED
      where: {
        ...projectFilter,
        OR: [{ dsrId: null }, { dsr: { status: "APPROVED" } }],
      },
      include: { worker: true },
    }),
    prisma.subcontractOrder.findMany({
      where: projectFilter,
      include: { progressRecords: true },
    }),
    prisma.projectExpense.findMany({
      where: { ...projectFilter, status: { in: ["APPROVED", "PAID"] } },
    }),
    prisma.payment.findMany({ where: projectFilter }),
    prisma.projectBudget.findMany({ where: projectFilter }),
    prisma.purchaseOrder.findMany({
      where: { ...projectFilter, status: { in: ["DRAFT", "SENT", "PARTIAL_RECEIVED"] } },
      include: { lines: true },
    }),
    prisma.payrollRecord.findMany({
      select: { period: true, workerId: true, insuranceEmployer: true },
    }),
  ]);

  function groupByProject<T extends { projectId: string | null }>(rows: T[]) {
    const map = new Map<string, T[]>();
    for (const row of rows) {
      if (!row.projectId) continue;
      const list = map.get(row.projectId);
      if (list) list.push(row);
      else map.set(row.projectId, [row]);
    }
    return map;
  }

  const contractsByProj = groupByProject(contracts);
  const vosByProj = groupByProject(approvedVos);
  const movesByProj = groupByProject(stockMovements);
  const tsByProj = groupByProject(timesheets);
  const subByProj = groupByProject(subcontracts);
  const expByProj = groupByProject(expenses);
  const payByProj = groupByProject(payments);
  const budgetByProj = groupByProject(budgets);
  const poByProj = groupByProject(purchaseOrders);

  // Phân bổ bảo hiểm DN từ bản chốt lương theo tỷ lệ công nội bộ của từng kỳ/dự án
  const employerInsuranceByProject = new Map<string, number>();
  const internalUnitsByKey = new Map<string, number>();
  const internalUnitsByWorkerPeriod = new Map<string, number>();
  for (const ts of timesheets) {
    if (ts.worker.workerType !== "INTERNAL_TECH") continue;
    const period = ts.workDate.toISOString().slice(0, 7);
    const key = `${period}:${ts.workerId}`;
    internalUnitsByWorkerPeriod.set(key, (internalUnitsByWorkerPeriod.get(key) ?? 0) + ts.workUnits);
    const projKey = `${key}:${ts.projectId}`;
    internalUnitsByKey.set(projKey, (internalUnitsByKey.get(projKey) ?? 0) + ts.workUnits);
  }
  for (const rec of payrollRecords) {
    if (rec.insuranceEmployer <= 0) continue;
    const key = `${rec.period}:${rec.workerId}`;
    const totalUnits = internalUnitsByWorkerPeriod.get(key) ?? 0;
    if (totalUnits <= 0) continue;
    for (const [projKey, units] of internalUnitsByKey.entries()) {
      if (!projKey.startsWith(`${key}:`)) continue;
      const projectId = projKey.slice(key.length + 1);
      const share = rec.insuranceEmployer * (units / totalUnits);
      employerInsuranceByProject.set(
        projectId,
        (employerInsuranceByProject.get(projectId) ?? 0) + share
      );
    }
  }

  for (const projectId of projectIds) {
    const pContracts = contractsByProj.get(projectId) ?? [];
    const pVos = vosByProj.get(projectId) ?? [];
    const pMoves = movesByProj.get(projectId) ?? [];
    const pTs = tsByProj.get(projectId) ?? [];
    const pSub = subByProj.get(projectId) ?? [];
    const pExp = expByProj.get(projectId) ?? [];
    const pPay = payByProj.get(projectId) ?? [];
    const pBudget = budgetByProj.get(projectId) ?? [];
    const pPo = poByProj.get(projectId) ?? [];

    const originalContractValue = pContracts.reduce((sum, c) => sum + c.originalValue, 0);
    const approvedVoSellDelta = pVos.reduce((sum, v) => sum + v.sellDelta, 0);

    let issuedMaterialCost = 0;
    let returnedMaterialCost = 0;
    for (const m of pMoves) {
      const moveCost = m.lines.reduce((s, l) => s + l.totalCost, 0);
      if (m.movementType === "ISSUE_PROJECT") issuedMaterialCost += moveCost;
      if (m.movementType === "RETURN_PROJECT") returnedMaterialCost += moveCost;
    }

    let internalLaborCost = 0;
    let casualLaborCost = 0;
    for (const ts of pTs) {
      if (ts.worker.workerType === "INTERNAL_TECH") internalLaborCost += ts.computedLaborCost;
      else casualLaborCost += ts.computedLaborCost;
    }

    const subcontractCertifiedCost = pSub.reduce(
      (sum, ord) => sum + ord.progressRecords.reduce((s, rec) => s + rec.certifiedAmount, 0),
      0
    );
    // Chi phí đã cam kết: PO còn chưa nhận hàng + phần giá trị giao khoán chưa nghiệm thu
    const committedMaterialCost = pPo.reduce(
      (sum, po) =>
        sum +
        po.lines.reduce(
          (s, l) => s + Math.max(0, l.baseQty - l.receivedBaseQty) * l.unitPrice,
          0
        ),
      0
    );
    const committedSubcontractCost = pSub.reduce((sum, ord) => {
      const certified = ord.progressRecords.reduce((s, rec) => s + rec.certifiedAmount, 0);
      return sum + Math.max(0, ord.contractAmount - certified);
    }, 0);

    let equipmentRentalExpense = 0;
    let siteOverheadExpense = 0;
    for (const e of pExp) {
      if (e.expenseCategory === "EQUIPMENT_RENTAL") equipmentRentalExpense += e.amount;
      else siteOverheadExpense += e.amount;
    }

    let cashInTotal = 0;
    let cashOutTotal = 0;
    for (const p of pPay) {
      if (p.direction === "INBOUND_AR") cashInTotal += p.amount;
      if (p.direction === "OUTBOUND_AP") cashOutTotal += p.amount;
    }

    result.set(
      projectId,
      computeProjectFinancialSummary({
        originalContractValue,
        approvedVoSellDelta,
        issuedMaterialCost,
        returnedMaterialCost,
        internalLaborCost,
        casualLaborCost,
        subcontractCertifiedCost,
        equipmentRentalExpense,
        siteOverheadExpense,
        cashInTotal,
        cashOutTotal,
        employerInsuranceCost: employerInsuranceByProject.get(projectId) ?? 0,
        budgets: pBudget,
        committedByCategory: {
          MATERIAL: committedMaterialCost,
          SUBCONTRACT: committedSubcontractCost,
        },
      })
    );
  }
  return result;
}

async function buildProjectFinanceSummary(projectId: string) {
  const map = await buildProjectFinanceSummaries([projectId]);
  return map.get(projectId)!;
}

export async function getDashboardOverview(accessibleProjectIds?: string[] | null) {
  const restricted = Array.isArray(accessibleProjectIds);
  const projectWhere = restricted ? { id: { in: accessibleProjectIds } } : undefined;
  const childWhere = restricted ? { projectId: { in: accessibleProjectIds } } : undefined;

  const [projects, recentDsrs, qaqcCount, customers, provinces, users] =
    await Promise.all([
      prisma.project.findMany({
        where: projectWhere,
        include: { customer: true, tasks: true, province: true, commune: true },
        orderBy: { createdAt: "asc" },
      }),
      prisma.dailySiteReport.findMany({
        where: childWhere,
        include: {
          project: true,
          workLogs: true,
          timesheets: true,
        },
        orderBy: { reportDate: "desc" },
        take: 5,
      }),
      prisma.qaqcForm.count({ where: childWhere }),
      prisma.customer.findMany({ orderBy: { code: "asc" } }),
      prisma.province.findMany({
        orderBy: { name: "asc" },
        select: { code: true, name: true, shortCode: true, divisionType: true },
      }),
      prisma.user.findMany({
        where: { isActive: true },
        select: { id: true, name: true, email: true, role: true },
        orderBy: { name: "asc" },
      }),
    ]);

  const financeByProject = await buildProjectFinanceSummaries(projects.map((p) => p.id));
  const projectRows: ProjectOverviewRow[] = projects.map((p) => {
    const finance = financeByProject.get(p.id)!;
    const avgProgressPct =
      p.tasks.length > 0
        ? Math.round(
            (p.tasks.reduce((s, t) => s + t.progressPct, 0) / p.tasks.length) * 10
          ) / 10
        : 0;
    return {
      id: p.id,
      code: p.code,
      name: p.name,
      customerId: p.customerId,
      customerName: p.customer.name,
      segment: p.segment,
      status: p.status,
      totalAreaM2: p.totalAreaM2,
      pmName: p.pmName,
      designEngineerName: p.designEngineerName,
      provinceCode: p.provinceCode,
      provinceName: p.province?.name ?? null,
      communeCode: p.communeCode,
      communeName: p.commune?.name ?? null,
      siteAddress: p.siteAddress,
      addressDetail: p.addressDetail ?? p.siteAddress ?? null,
      lat: p.lat,
      lng: p.lng,
      siteRadiusM: p.siteRadiusM,
      startDate: p.startDate ? p.startDate.toISOString() : null,
      targetEndDate: p.targetEndDate ? p.targetEndDate.toISOString() : null,
      createdAt: p.createdAt.toISOString(),
      avgProgressPct,
      finance,
    };
  });

  const totals = projectRows.reduce(
    (acc, row) => ({
      totalRevenue: acc.totalRevenue + row.finance.contractRevenue,
      totalActualCost: acc.totalActualCost + row.finance.totalActualCost,
      totalGrossProfit: acc.totalGrossProfit + row.finance.grossProfit,
      totalNetCashflow: acc.totalNetCashflow + row.finance.netCashflow,
    }),
    {
      totalRevenue: 0,
      totalActualCost: 0,
      totalGrossProfit: 0,
      totalNetCashflow: 0,
    }
  );

  return {
    projectRows,
    totals,
    recentDsrs,
    qaqcCount,
    customers,
    provinces,
    users,
  };
}

export async function getProjectDetail(projectId: string) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: {
      customer: true,
      surveys: true,
      zones: { orderBy: { zoneCode: "asc" } },
      boqVersions: {
        orderBy: { versionNo: "desc" },
        include: {
          sections: { orderBy: { sortOrder: "asc" } },
          lines: {
            include: {
              zone: true,
              item: {
                include: {
                  uomConversions: true,
                  kitComponents: { include: { componentItem: true } },
                },
              },
            },
          },
        },
      },
      contracts: {
        include: {
          milestones: { orderBy: { sequenceNo: "asc" } },
          variationOrders: { orderBy: { createdAt: "desc" } },
        },
      },
      subcontractOrders: {
        include: {
          subcontractor: true,
          progressRecords: { orderBy: { periodNo: "asc" } },
        },
        orderBy: { orderNo: "asc" },
      },
      tasks: {
        include: { zone: true },
        orderBy: { phaseCode: "asc" },
      },
      qaqcForms: {
        include: { zone: true },
        orderBy: { createdAt: "desc" },
      },
      stockMovements: {
        include: { lines: { include: { item: true } }, fromWarehouse: true, toWarehouse: true },
        orderBy: { postedAt: "desc" },
      },
      timesheets: {
        include: { worker: true },
        orderBy: { workDate: "desc" },
      },
      expenses: { orderBy: { expenseDate: "desc" } },
      payments: { orderBy: { paymentDate: "desc" } },
      invoicesIpc: { orderBy: { createdAt: "desc" } },
    },
  });

  if (!project) return null;

  const [finance, catalogItems, subcontractors] = await Promise.all([
    buildProjectFinanceSummary(project.id),
    prisma.item.findMany({
      include: { uomConversions: true },
      orderBy: { sku: "asc" },
    }),
    prisma.subcontractor.findMany({ orderBy: { code: "asc" } }),
  ]);
  const activeBoq = project.boqVersions[0] ?? null;

  const explodedMaterials = activeBoq
    ? explodeBoqMaterialTakeoff(
        activeBoq.lines.map((line) => ({
          itemId: line.itemId,
          sku: line.item.sku,
          name: line.item.name,
          itemType: line.item.itemType,
          qty: line.qty,
          uom: line.uom,
          wastagePct: line.wastagePct,
          kitComponents: line.item.kitComponents.map((kc) => ({
            componentItemId: kc.componentItemId,
            componentSku: kc.componentItem.sku,
            componentName: kc.componentItem.name,
            quantityPerKit: kc.quantityPerKit,
            baseUom: kc.componentItem.baseUom,
          })),
        }))
      )
    : [];

  return {
    project,
    finance,
    activeBoq,
    explodedMaterials,
    catalogItems,
    subcontractors,
  };
}

export async function getSiteWorkWorkspace(accessibleProjectIds?: string[] | null) {
  const restricted = Array.isArray(accessibleProjectIds);
  const projectWhere = restricted ? { id: { in: accessibleProjectIds! } } : {};
  const childWhere = restricted ? { projectId: { in: accessibleProjectIds! } } : {};

  const [projects, tasks, zones, workItems, workers, subcontractors, reports, timesheets, payrollLocks] =
    await Promise.all([
      prisma.project.findMany({ where: projectWhere, orderBy: { code: "asc" } }),
      prisma.projectTask.findMany({
        where: childWhere,
        include: { zone: true, project: true },
        orderBy: { phaseCode: "asc" },
      }),
      prisma.irrigationZone.findMany({ where: childWhere, orderBy: { zoneCode: "asc" } }),
      prisma.workItemCatalog.findMany({ orderBy: { code: "asc" } }),
      prisma.worker.findMany({ where: { isActive: true }, orderBy: { code: "asc" } }),
      prisma.subcontractor.findMany({ orderBy: { code: "asc" } }),
      prisma.dailySiteReport.findMany({
        where: childWhere,
        include: {
          project: true,
          workLogs: { include: { zone: true, workItem: true, subcontractor: true } },
          timesheets: { include: { worker: true } },
          expenses: true,
        },
        orderBy: { reportDate: "desc" },
        take: 15,
      }),
      prisma.laborTimesheet.findMany({
        where: childWhere,
        include: {
          worker: true,
          project: { select: { code: true, name: true } },
          dsr: { select: { reportNo: true } },
        },
        orderBy: { workDate: "desc" },
        take: 500,
      }),
      prisma.payrollLock.findMany({ orderBy: { period: "desc" }, take: 24 }),
    ]);

  return {
    projects,
    tasks,
    zones,
    workItems,
    workers,
    subcontractors,
    reports,
    timesheets,
    payrollLocks,
  };
}

export async function getWarehouseWorkspace(accessibleProjectIds?: string[] | null) {
  const restricted = Array.isArray(accessibleProjectIds);
  const projectWhere = restricted ? { id: { in: accessibleProjectIds! } } : {};
  const movementWhere = restricted
    ? { OR: [{ projectId: { in: accessibleProjectIds! } }, { projectId: null }] }
    : {};
  const [items, warehouses, balances, movements, projects] = await Promise.all([
    prisma.item.findMany({
      include: {
        uomConversions: true,
        kitComponents: { include: { componentItem: true } },
        substitutes: { include: { substituteItem: true } },
      },
      orderBy: { sku: "asc" },
    }),
    prisma.warehouse.findMany({ orderBy: { code: "asc" } }),
    prisma.stockBalance.findMany({
      include: { warehouse: true, item: true },
    }),
    prisma.stockMovement.findMany({
      where: movementWhere,
      include: {
        project: true,
        fromWarehouse: true,
        toWarehouse: true,
        lines: { include: { item: true } },
      },
      orderBy: { postedAt: "desc" },
      take: 120,
    }),
    prisma.project.findMany({ where: projectWhere, orderBy: { code: "asc" } }),
  ]);

  const [allowanceResults, avgCosts] = await Promise.all([
    Promise.all(projects.map((p) => computeProjectBoqAllowance(prisma, p.id))),
    getAveragePurchaseCosts(prisma, items.map((i) => i.id)),
  ]);
  const boqAllowances = allowanceResults.flatMap((r) => r.rows);

  return { items, warehouses, balances, movements, projects, boqAllowances, avgCosts };
}

export async function getQaqcWorkspace(accessibleProjectIds?: string[] | null) {
  const restricted = Array.isArray(accessibleProjectIds);
  const projectWhere = restricted ? { id: { in: accessibleProjectIds! } } : {};
  const childWhere = restricted ? { projectId: { in: accessibleProjectIds! } } : {};
  const [forms, projects, zones] = await Promise.all([
    prisma.qaqcForm.findMany({
      where: childWhere,
      include: { project: true, zone: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.project.findMany({ where: projectWhere, orderBy: { code: "asc" } }),
    prisma.irrigationZone.findMany({ where: childWhere, orderBy: { zoneCode: "asc" } }),
  ]);

  return { forms, projects, zones };
}

export async function getWalletWorkspace(
  viewer: { id: string; role: string },
  accessibleProjectIds?: string[] | null
) {
  const userId = viewer.id;
  // Chỉ Giám đốc & Kế toán được xem toàn bộ ví/phiếu của công ty; vai trò khác chỉ thấy ví của mình
  const canViewAll = viewer.role === "DIRECTOR" || viewer.role === "ACCOUNTING";
  const restricted = Array.isArray(accessibleProjectIds);
  const projectWhere = restricted ? { id: { in: accessibleProjectIds! } } : {};
  const myWalletLookup = await prisma.engineerWallet.findUnique({
    where: { userId },
    select: { id: true },
  });
  const myWalletId = myWalletLookup?.id ?? "__none__";
  const walletWhere = canViewAll ? {} : { userId };
  const ownWalletWhere = canViewAll ? {} : { walletId: myWalletId };

  const [
    projects,
    categories,
    contentTemplates,
    wallets,
    advances,
    claims,
    transfers,
    targetUsers,
    myWallet,
    walletTransactions,
  ] = await Promise.all([
    prisma.project.findMany({ where: projectWhere, orderBy: { code: "asc" }, select: { id: true, code: true, name: true } }),
    prisma.cashCategory.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: {
        id: true, code: true, name: true, parentId: true, roleScope: true,
        keywords: true, defaultLimit: true, sortOrder: true, isActive: true,
      },
    }),
    prisma.expenseContentTemplate.findMany({
      orderBy: { name: "asc" },
      select: {
        id: true, name: true, normalizedName: true, categoryId: true,
        keywords: true, defaultAmount: true, isActive: true,
      },
    }),
    prisma.engineerWallet.findMany({
      where: walletWhere,
      include: { user: { select: { id: true, name: true, email: true, role: true } } },
      orderBy: { balance: "desc" },
    }),
    prisma.cashAdvanceRequest.findMany({
      where: ownWalletWhere,
      include: {
        wallet: { include: { user: { select: { name: true, email: true } } } },
        project: { select: { id: true, code: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    prisma.expenseClaim.findMany({
      where: ownWalletWhere,
      include: {
        wallet: { include: { user: { select: { name: true, email: true } } } },
        project: { select: { id: true, code: true, name: true } },
        category: { select: { name: true, code: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    prisma.walletTransfer.findMany({
      where: canViewAll
        ? {}
        : { OR: [{ fromWalletId: myWalletId }, { toWalletId: myWalletId }] },
      include: {
        fromWallet: { include: { user: { select: { id: true, name: true } } } },
        toWallet: { include: { user: { select: { id: true, name: true } } } },
      },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    prisma.user.findMany({
      where: {
        isActive: true,
        role: { in: ["PM_SITE", "DESIGN", "SALES", "DIRECTOR", "ACCOUNTING"] },
      },
      select: { id: true, name: true, role: true, email: true },
      orderBy: { name: "asc" },
    }),
    prisma.engineerWallet.findUnique({
      where: { userId },
      include: {
        user: { select: { id: true, name: true, email: true, role: true } },
        transactions: { orderBy: { createdAt: "desc" }, take: 30 },
      },
    }),
    prisma.walletTransaction.findMany({
      where: canViewAll ? {} : { walletId: myWalletId },
      include: {
        wallet: { include: { user: { select: { name: true } } } },
        project: { select: { code: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 250,
    }),
  ]);

  return {
    projects, categories, contentTemplates, wallets, advances, claims, transfers, targetUsers, myWallet, walletTransactions,
  };
}

export async function getWorkforceWorkspace(accessibleProjectIds?: string[] | null) {
  const restricted = Array.isArray(accessibleProjectIds);
  const projectWhere = restricted ? { id: { in: accessibleProjectIds! } } : {};
  const childWhere = restricted ? { projectId: { in: accessibleProjectIds! } } : {};
  const [workers, subcontractors, workItems, settlements, projects] =
    await Promise.all([
      prisma.worker.findMany({
        include: {
          timesheets: { where: childWhere, include: { project: true }, orderBy: { workDate: "desc" } },
          settlements: { where: childWhere, include: { project: true }, orderBy: { paidAt: "desc" } },
        },
        orderBy: { code: "asc" },
      }),
      prisma.subcontractor.findMany({
        include: {
          orders: {
            where: childWhere,
            include: { project: true, progressRecords: true },
          },
        },
        orderBy: { code: "asc" },
      }),
      prisma.workItemCatalog.findMany({ orderBy: { code: "asc" } }),
      prisma.laborAdvanceSettlement.findMany({
        where: childWhere,
        include: { worker: true, project: true },
        orderBy: { docNo: "desc" },
      }),
      prisma.project.findMany({ where: projectWhere, orderBy: { code: "asc" } }),
    ]);

  return { workers, subcontractors, workItems, settlements, projects };
}

export interface UserOption {
  id: string;
  name: string;
  email: string;
  role: string;
}

export interface SavedProjectView {
  id: string;
  name: string;
  isShared: boolean;
  isOwner: boolean;
  ownerName: string;
  configJson: string;
}

export interface ProjectFormOptions {
  customers: Array<{ id: string; code: string; name: string }>;
  provinces: Array<{
    code: number;
    name: string;
    shortCode: string;
    divisionType: string | null;
  }>;
}

/** Danh mục cần cho form tạo/sửa dự án (khách hàng + tỉnh/thành). */
export async function getProjectFormOptions(): Promise<ProjectFormOptions> {
  const [customers, provinces] = await Promise.all([
    prisma.customer.findMany({
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true },
    }),
    prisma.province.findMany({
      orderBy: { name: "asc" },
      select: { code: true, name: true, shortCode: true, divisionType: true },
    }),
  ]);
  return { customers, provinces };
}

export async function getProjectSavedViews(userId: string): Promise<SavedProjectView[]> {
  const views = await prisma.savedView.findMany({
    where: { module: "PROJECTS", OR: [{ userId }, { isShared: true }] },
    include: { user: { select: { name: true } } },
    orderBy: [{ createdAt: "asc" }],
  });
  return views.map((v) => ({
    id: v.id,
    name: v.name,
    isShared: v.isShared,
    isOwner: v.userId === userId,
    ownerName: v.user.name,
    configJson: v.configJson,
  }));
}

export interface ProjectDrawerData {
  boq: ProjectBoqAllowance;
  advanceRequests: {
    id: string;
    requestNo: string;
    engineerName: string;
    amount: number;
    purpose: string;
    status: string;
    createdAt: string;
  }[];
  expenseClaims: {
    id: string;
    claimNo: string;
    engineerName: string;
    categoryName: string;
    amount: number;
    description: string;
    expenseDate: string;
    status: string;
  }[];
  walletSummary: {
    totalAdvanced: number;
    totalSpent: number;
    pendingAdvanceCount: number;
    pendingClaimCount: number;
  };
  dailyReports: {
    id: string;
    reportNo: string;
    reportDate: string;
    workTitle: string;
    qtyDoneToday: number;
    uom: string;
    workerCount: number;
    laborCost: number;
    issues: string | null;
    status: string;
  }[];
  variationOrders: {
    id: string;
    voNo: string;
    description: string;
    reason: string;
    status: string;
    costDelta: number;
    sellDelta: number;
    daysExtension: number;
    createdAt: string;
  }[];
  comments: {
    id: string;
    authorId: string;
    authorName: string;
    body: string;
    createdAt: string;
  }[];
  members: {
    id: string;
    userId: string;
    userName: string;
    email: string;
    roleInProject: string;
    note: string | null;
  }[];
  auditLogs: {
    id: string;
    actorName: string;
    action: string;
    entityType: string;
    summary: string;
    createdAt: string;
  }[];
}

export async function getProjectDrawerData(
  projectId: string
): Promise<ProjectDrawerData | null> {
  const exists = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true },
  });
  if (!exists) return null;

  const [boq, advances, claims, reports, variationOrders, comments, members, auditLogs] =
    await Promise.all([
      computeProjectBoqAllowance(prisma, projectId),
      prisma.cashAdvanceRequest.findMany({
        where: { projectId },
        include: { wallet: { include: { user: { select: { name: true } } } } },
        orderBy: { createdAt: "desc" },
        take: 40,
      }),
      prisma.expenseClaim.findMany({
        where: { projectId },
        include: {
          wallet: { include: { user: { select: { name: true } } } },
          category: { select: { name: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 40,
      }),
      prisma.dailySiteReport.findMany({
        where: { projectId },
        include: {
          workLogs: { orderBy: { id: "asc" }, take: 1 },
          timesheets: true,
        },
        orderBy: { reportDate: "desc" },
        take: 15,
      }),
      prisma.variationOrder.findMany({
        where: { projectId },
        orderBy: { createdAt: "desc" },
        take: 20,
      }),
      prisma.comment.findMany({
        where: { projectId },
        include: { author: { select: { id: true, name: true } } },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
      prisma.projectMember.findMany({
        where: { projectId },
        include: { user: { select: { id: true, name: true, email: true } } },
        orderBy: { createdAt: "asc" },
      }),
      prisma.auditLog.findMany({
        where: { OR: [{ projectId }, { entityType: "PROJECT", entityId: projectId }] },
        orderBy: { createdAt: "desc" },
        take: 40,
      }),
    ]);

  const advanceRequests = advances.map((a) => ({
    id: a.id,
    requestNo: a.requestNo,
    engineerName: a.wallet.user.name,
    amount: a.amount,
    purpose: a.purpose,
    status: a.status,
    createdAt: a.createdAt.toISOString(),
  }));

  const expenseClaims = claims.map((c) => ({
    id: c.id,
    claimNo: c.claimNo,
    engineerName: c.wallet.user.name,
    categoryName: c.category.name,
    amount: c.amount,
    description: c.description,
    expenseDate: c.expenseDate.toISOString(),
    status: c.status,
  }));

  const totalAdvanced = advances
    .filter((a) => a.status === "DISBURSED")
    .reduce((sum, a) => sum + a.amount, 0);
  const totalSpent = claims
    .filter((c) => c.status === "APPROVED")
    .reduce((sum, c) => sum + c.amount, 0);

  return {
    boq,
    advanceRequests,
    expenseClaims,
    walletSummary: {
      totalAdvanced,
      totalSpent,
      pendingAdvanceCount: advances.filter((a) => a.status === "PENDING").length,
      pendingClaimCount: claims.filter((c) => c.status === "PENDING").length,
    },
    dailyReports: reports.map((r) => {
      const firstLog = r.workLogs[0];
      return {
        id: r.id,
        reportNo: r.reportNo,
        reportDate: r.reportDate.toISOString(),
        workTitle: firstLog?.workTitle ?? "—",
        qtyDoneToday: firstLog?.qtyDoneToday ?? 0,
        uom: firstLog?.uom ?? "",
        workerCount: r.timesheets.length,
        laborCost: r.timesheets.reduce((sum, t) => sum + t.computedLaborCost, 0),
        issues: r.issuesBlockers,
        status: r.status,
      };
    }),
    variationOrders: variationOrders.map((v) => ({
      id: v.id,
      voNo: v.voNo,
      description: v.description,
      reason: v.reason,
      status: v.status,
      costDelta: v.costDelta,
      sellDelta: v.sellDelta,
      daysExtension: v.daysExtension,
      createdAt: v.createdAt.toISOString(),
    })),
    comments: comments.map((c) => ({
      id: c.id,
      authorId: c.author.id,
      authorName: c.author.name,
      body: c.body,
      createdAt: c.createdAt.toISOString(),
    })),
    members: members.map((m) => ({
      id: m.id,
      userId: m.user.id,
      userName: m.user.name,
      email: m.user.email,
      roleInProject: m.roleInProject,
      note: m.note,
    })),
    auditLogs: auditLogs.map((a) => ({
      id: a.id,
      actorName: a.actorName,
      action: a.action,
      entityType: a.entityType,
      summary: a.summary,
      createdAt: a.createdAt.toISOString(),
    })),
  };
}

export interface MobileHomeData {
  myWallet: { id: string; balance: number; advanceLimit: number } | null;
  myPendingAdvanceAmount: number;
  myPendingClaimAmount: number;
  pendingClaimCountAll: number;
  pendingAdvanceCountAll: number;
  memberProjects: {
    id: string;
    code: string;
    name: string;
    status: string;
    segment: string;
    customerName: string;
    provinceName: string | null;
    roleInProject: string;
  }[];
}

export async function getMobileHomeData(userId: string): Promise<MobileHomeData> {
  const [wallet, advances, claims, pendingAdvanceAll, pendingClaimAll, memberships] =
    await Promise.all([
      prisma.engineerWallet.findUnique({ where: { userId } }),
      prisma.cashAdvanceRequest.findMany({
        where: { wallet: { userId }, status: "PENDING" },
        select: { amount: true },
      }),
      prisma.expenseClaim.findMany({
        where: { wallet: { userId }, status: "PENDING" },
        select: { amount: true },
      }),
      prisma.cashAdvanceRequest.count({ where: { status: "PENDING" } }),
      prisma.expenseClaim.count({ where: { status: "PENDING" } }),
      prisma.projectMember.findMany({
        where: { userId },
        include: { project: { include: { customer: true, province: true } } },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
    ]);

  return {
    myWallet: wallet
      ? { id: wallet.id, balance: wallet.balance, advanceLimit: wallet.advanceLimit }
      : null,
    myPendingAdvanceAmount: advances.reduce((s, a) => s + a.amount, 0),
    myPendingClaimAmount: claims.reduce((s, c) => s + c.amount, 0),
    pendingClaimCountAll: pendingClaimAll,
    pendingAdvanceCountAll: pendingAdvanceAll,
    memberProjects: memberships.map((m) => ({
      id: m.project.id,
      code: m.project.code,
      name: m.project.name,
      status: m.project.status,
      segment: m.project.segment,
      customerName: m.project.customer.name,
      provinceName: m.project.province?.name ?? null,
      roleInProject: m.roleInProject,
    })),
  };
}

export interface MobileProjectItem {
  id: string;
  code: string;
  name: string;
  customerName: string;
  addressDetail: string | null;
  communeName: string | null;
  provinceName: string | null;
  segment: string;
  status: string;
  lat: number | null;
  lng: number | null;
  siteRadiusM: number;
  avgProgressPct: number;
  memberRole: string | null;
}

export async function getMobileProjects(
  userId: string,
  role?: string
): Promise<MobileProjectItem[]> {
  const exempt = !role || isProjectScopeExempt(role);
  const projects = await prisma.project.findMany({
    where: exempt ? undefined : { members: { some: { userId } } },
    include: {
      customer: true,
      province: true,
      commune: true,
      tasks: { select: { progressPct: true } },
      members: { where: { userId }, select: { roleInProject: true } },
    },
    orderBy: { code: "asc" },
  });
  return projects.map((p) => ({
    id: p.id,
    code: p.code,
    name: p.name,
    customerName: p.customer.name,
    addressDetail: p.addressDetail ?? p.siteAddress ?? null,
    communeName: p.commune?.name ?? null,
    provinceName: p.province?.name ?? null,
    segment: p.segment,
    status: p.status,
    lat: p.lat,
    lng: p.lng,
    siteRadiusM: p.siteRadiusM,
    avgProgressPct:
      p.tasks.length > 0
        ? Math.round((p.tasks.reduce((s, t) => s + t.progressPct, 0) / p.tasks.length) * 10) / 10
        : 0,
    memberRole: p.members[0]?.roleInProject ?? null,
  }));
}

export async function getMobileProjectDetail(projectId: string) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: {
      customer: true,
      province: true,
      commune: true,
      tasks: { select: { progressPct: true } },
    },
  });
  if (!project) return null;
  const [finance, drawer] = await Promise.all([
    buildProjectFinanceSummary(projectId),
    getProjectDrawerData(projectId),
  ]);
  const avgProgressPct =
    project.tasks.length > 0
      ? Math.round((project.tasks.reduce((s, t) => s + t.progressPct, 0) / project.tasks.length) * 10) / 10
      : 0;
  return {
    project: {
      id: project.id,
      code: project.code,
      name: project.name,
      segment: project.segment,
      status: project.status,
      customerName: project.customer.name,
      address: [project.addressDetail ?? project.siteAddress, project.commune?.name, project.province?.name]
        .filter(Boolean)
        .join(", "),
      lat: project.lat,
      lng: project.lng,
      totalAreaM2: project.totalAreaM2,
      pmName: project.pmName,
    },
    avgProgressPct,
    finance,
    drawer,
  };
}

export interface MobileFieldData {
  projects: { id: string; code: string; name: string }[];
  workers: {
    id: string;
    code: string;
    fullName: string;
    workerType: string;
    dailyWageRate: number;
    monthlyBaseSalary: number;
    defaultSiteAllowance: number;
  }[];
  workItems: { id: string; code: string; name: string; uom: string }[];
}

export async function getMobileFieldData(
  user?: { id: string; role: string }
): Promise<MobileFieldData> {
  const exempt = !user || isProjectScopeExempt(user.role);
  const [projects, workers, workItems] = await Promise.all([
    prisma.project.findMany({
      where: exempt ? undefined : { members: { some: { userId: user!.id } } },
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true },
    }),
    prisma.worker.findMany({
      where: { isActive: true },
      orderBy: { code: "asc" },
      select: {
        id: true,
        code: true,
        fullName: true,
        workerType: true,
        dailyWageRate: true,
        monthlyBaseSalary: true,
        defaultSiteAllowance: true,
      },
    }),
    prisma.workItemCatalog.findMany({
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true, uom: true },
    }),
  ]);
  return { projects, workers, workItems };
}

export interface MobileExpenseFormData {
  projects: { id: string; code: string; name: string }[];
  categories: { id: string; code: string; name: string; defaultLimit: number; keywords: string | null }[];
  templates: { id: string; name: string; categoryId: string | null; keywords: string | null; defaultAmount: number }[];
}

export async function getMobileExpenseFormData(
  user?: { id: string; role: string }
): Promise<MobileExpenseFormData> {
  const exempt = !user || isProjectScopeExempt(user.role);
  const [projects, categories, templates] = await Promise.all([
    prisma.project.findMany({
      where: exempt ? undefined : { members: { some: { userId: user!.id } } },
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true },
    }),
    prisma.cashCategory.findMany({
      where: { isActive: true, roleScope: "FIELD", parentId: { not: null } },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, code: true, name: true, defaultLimit: true, keywords: true },
    }),
    prisma.expenseContentTemplate.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, categoryId: true, keywords: true, defaultAmount: true },
    }),
  ]);
  return { projects, categories, templates };
}

export async function getWarrantyWorkspace(accessibleProjectIds?: string[] | null) {
  const restricted = Array.isArray(accessibleProjectIds);
  const projectWhere = restricted ? { id: { in: accessibleProjectIds! } } : {};
  const childWhere = restricted ? { projectId: { in: accessibleProjectIds! } } : {};
  const [projects, contracts, warranties, tickets] = await Promise.all([
    prisma.project.findMany({ where: projectWhere, orderBy: { code: "asc" }, select: { id: true, code: true, name: true } }),
    prisma.contract.findMany({
      where: childWhere,
      include: { project: { select: { code: true, name: true } } },
      orderBy: { contractNo: "asc" },
    }),
    prisma.warrantyRecord.findMany({
      where: childWhere,
      include: {
        project: { select: { code: true, name: true } },
        contract: { select: { contractNo: true } },
        tickets: { select: { id: true, status: true } },
      },
      orderBy: { endDate: "desc" },
    }),
    prisma.serviceTicket.findMany({
      where: childWhere,
      include: {
        project: { select: { code: true, name: true } },
        warrantyRecord: { select: { contract: { select: { contractNo: true } } } },
      },
      orderBy: { ticketNo: "desc" },
    }),
  ]);
  return { projects, contracts, warranties, tickets };
}

export async function getProcurementWorkspace(accessibleProjectIds?: string[] | null) {
  const restricted = Array.isArray(accessibleProjectIds);
  const projectWhere = restricted ? { id: { in: accessibleProjectIds! } } : {};
  const childWhere = restricted ? { projectId: { in: accessibleProjectIds! } } : {};
  const [suppliers, items, projects, warehouses, materialRequests, purchaseOrders, purchaseInvoices] =
    await Promise.all([
      prisma.supplier.findMany({ orderBy: { code: "asc" } }),
      prisma.item.findMany({
        where: { itemType: { in: ["PRODUCT", "KIT"] } },
        orderBy: { sku: "asc" },
        select: {
          id: true,
          sku: true,
          name: true,
          baseUom: true,
          standardCost: true,
          listPrice: true,
          itemType: true,
          category: true,
        },
      }),
      prisma.project.findMany({ where: projectWhere, orderBy: { code: "asc" }, select: { id: true, code: true, name: true } }),
      prisma.warehouse.findMany({ orderBy: { code: "asc" } }),
      prisma.materialRequest.findMany({
        where: childWhere,
        include: {
          project: { select: { code: true, name: true } },
          lines: { include: { item: { select: { sku: true, name: true } } } },
          purchaseOrders: { select: { poNo: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 120,
      }),
      prisma.purchaseOrder.findMany({
        where: childWhere,
        include: {
          supplier: { select: { name: true } },
          project: { select: { code: true } },
          materialRequest: { select: { mrNo: true } },
          lines: { include: { item: { select: { sku: true, name: true, baseUom: true } } } },
        },
        orderBy: { createdAt: "desc" },
        take: 120,
      }),
      prisma.purchaseInvoice.findMany({
        where: childWhere,
        include: {
          supplier: { select: { name: true } },
          project: { select: { code: true } },
          po: { select: { poNo: true } },
          payments: { orderBy: { paidAt: "desc" } },
        },
        orderBy: { createdAt: "desc" },
        take: 150,
      }),
    ]);
  return { suppliers, items, projects, warehouses, materialRequests, purchaseOrders, purchaseInvoices };
}
