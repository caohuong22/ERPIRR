import { beforeEach, describe, expect, it, vi } from "vitest";

const { prismaMock, requireRoleMock, writeAuditMock, revalidatePathMock } = vi.hoisted(() => ({
  prismaMock: {
    worker: { findUnique: vi.fn(), update: vi.fn(), create: vi.fn() },
    docSequence: { upsert: vi.fn() },
  },
  requireRoleMock: vi.fn(),
  writeAuditMock: vi.fn(),
  revalidatePathMock: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: revalidatePathMock }));
vi.mock("@/lib/auth", () => ({
  requireRole: requireRoleMock,
  ACCESS_DENIED_MESSAGE: "Bạn không có quyền thực hiện thao tác này với vai trò hiện tại.",
}));
vi.mock("@/lib/audit", () => ({ writeAudit: writeAuditMock }));
vi.mock("@/lib/db", () => ({ prisma: prismaMock }));

import { toggleWorkerActiveAction, updateWorkerAction } from "../workforce-actions";

const director = { id: "u-dir", name: "Giám đốc", email: "dir@erpirr.vn", role: "DIRECTOR" };
const accounting = { id: "u-acc", name: "Kế toán", email: "acc@erpirr.vn", role: "ACCOUNTING" };

const existingWorker = {
  id: "w-1",
  code: "NV-01",
  fullName: "Phạm Văn Cũ",
  workerType: "INTERNAL_TECH",
  skillLevel: "WORKER",
  phone: "0900000000",
  monthlyBaseSalary: 13_000_000,
  dailyWageRate: 0,
  defaultSiteAllowance: 100_000,
  isActive: true,
};

const baseFields: Record<string, string> = {
  id: "w-1",
  fullName: "  Trần Văn Mới  ",
  workerType: "INTERNAL_TECH",
  skillLevel: "LEAD",
  phone: "",
  monthlyBaseSalary: "15000000",
  dailyWageRate: "999999",
  defaultSiteAllowance: "150000",
};

function workerForm(overrides: Record<string, string> = {}) {
  const fd = new FormData();
  for (const [key, value] of Object.entries({ ...baseFields, ...overrides })) fd.set(key, value);
  return fd;
}

beforeEach(() => {
  vi.resetAllMocks();
  requireRoleMock.mockResolvedValue(director);
  prismaMock.worker.findUnique.mockResolvedValue(existingWorker);
  prismaMock.worker.update.mockImplementation(
    async ({ data }: { where: { id: string }; data: Record<string, unknown> }) => ({
      ...existingWorker,
      ...data,
    })
  );
});

describe("updateWorkerAction", () => {
  it("chặn vai trò không phải Giám đốc/Kế toán", async () => {
    requireRoleMock.mockResolvedValue(null);

    const result = await updateWorkerAction(workerForm());

    expect(requireRoleMock).toHaveBeenCalledWith(["DIRECTOR", "ACCOUNTING"]);
    expect(result).toEqual({
      ok: false,
      error: "Bạn không có quyền thực hiện thao tác này với vai trò hiện tại.",
    });
    expect(prismaMock.worker.findUnique).not.toHaveBeenCalled();
  });

  it("Giám đốc sửa nhân công nội bộ: trim tên, bỏ SĐT rỗng, chỉ giữ lương tháng, ghi AuditLog", async () => {
    const result = await updateWorkerAction(workerForm());

    expect(result).toEqual({ ok: true });
    expect(prismaMock.worker.findUnique).toHaveBeenCalledWith({ where: { id: "w-1" } });
    expect(prismaMock.worker.update).toHaveBeenCalledWith({
      where: { id: "w-1" },
      data: {
        fullName: "Trần Văn Mới",
        workerType: "INTERNAL_TECH",
        skillLevel: "LEAD",
        phone: null,
        monthlyBaseSalary: 15_000_000,
        dailyWageRate: 0,
        defaultSiteAllowance: 150_000,
        contractNo: null,
        contractType: "INDEFINITE",
        contractStartDate: null,
        contractEndDate: null,
        insuranceSalary: 0,
        dependentCount: 0,
      },
    });
    expect(writeAuditMock).toHaveBeenCalledTimes(1);
    expect(writeAuditMock.mock.calls[0][0]).toMatchObject({
      actor: director,
      action: "WORKER_UPDATED",
      entityType: "WORKER",
      entityId: "w-1",
      metadata: {
        code: "NV-01",
        before: expect.objectContaining({
          fullName: "Phạm Văn Cũ",
          monthlyBaseSalary: 13_000_000,
          skillLevel: "WORKER",
        }),
        after: expect.objectContaining({
          fullName: "Trần Văn Mới",
          monthlyBaseSalary: 15_000_000,
          skillLevel: "LEAD",
        }),
      },
    });
    expect(revalidatePathMock).toHaveBeenCalledWith("/workforce");
    expect(revalidatePathMock).toHaveBeenCalledWith("/site-work");
  });

  it("chuyển sang thợ thời vụ: chỉ giữ đơn giá công nhật, lương tháng về 0", async () => {
    const result = await updateWorkerAction(
      workerForm({
        workerType: "DAILY_CASUAL",
        monthlyBaseSalary: "20000000",
        dailyWageRate: "450000",
        phone: "0912345678",
      })
    );

    expect(result).toEqual({ ok: true });
    expect(prismaMock.worker.update).toHaveBeenCalledWith({
      where: { id: "w-1" },
      data: expect.objectContaining({
        workerType: "DAILY_CASUAL",
        monthlyBaseSalary: 0,
        dailyWageRate: 450_000,
        phone: "0912345678",
      }),
    });
  });

  it("ACCOUNTING (Kế toán) được sửa thông tin lương/BHXH nhân công", async () => {
    requireRoleMock.mockResolvedValue(accounting);

    const result = await updateWorkerAction(workerForm());

    expect(result).toEqual({ ok: true });
    expect(prismaMock.worker.update).toHaveBeenCalledTimes(1);
  });

  it("báo lỗi khi không tìm thấy nhân công", async () => {
    prismaMock.worker.findUnique.mockResolvedValue(null);

    const result = await updateWorkerAction(workerForm());

    expect(result).toEqual({ ok: false, error: "Không tìm thấy nhân công" });
    expect(prismaMock.worker.update).not.toHaveBeenCalled();
    expect(writeAuditMock).not.toHaveBeenCalled();
  });

  it("validate dữ liệu trước khi chạm DB", async () => {
    const missingId = await updateWorkerAction(workerForm({ id: "  " }));
    expect(missingId).toEqual({ ok: false, error: "Thiếu thông tin nhân công cần sửa" });

    const shortName = await updateWorkerAction(workerForm({ fullName: "A" }));
    expect(shortName).toEqual({ ok: false, error: "Nhập họ tên nhân công" });

    const negativeSalary = await updateWorkerAction(
      workerForm({ monthlyBaseSalary: "-1" })
    );
    expect(negativeSalary).toEqual({ ok: false, error: "Lương tháng không được âm" });

    const negativeDaily = await updateWorkerAction(
      workerForm({ workerType: "DAILY_CASUAL", dailyWageRate: "-1" })
    );
    expect(negativeDaily).toEqual({ ok: false, error: "Đơn giá công nhật không được âm" });

    const negativeAllowance = await updateWorkerAction(
      workerForm({ defaultSiteAllowance: "-1" })
    );
    expect(negativeAllowance).toEqual({
      ok: false,
      error: "Phụ cấp công trình không được âm",
    });

    const badType = await updateWorkerAction(workerForm({ workerType: "KHONG_CO" }));
    expect(badType.ok).toBe(false);

    const badLevel = await updateWorkerAction(workerForm({ skillLevel: "KHONG_CO" }));
    expect(badLevel.ok).toBe(false);

    expect(prismaMock.worker.findUnique).not.toHaveBeenCalled();
    expect(prismaMock.worker.update).not.toHaveBeenCalled();
  });
});

describe("toggleWorkerActiveAction", () => {
  it("tạm ngưng nhân công và ghi AuditLog", async () => {
    await toggleWorkerActiveAction(
      workerForm({ workerId: "w-1", nextActive: "false" })
    );

    expect(prismaMock.worker.update).toHaveBeenCalledWith({
      where: { id: "w-1" },
      data: { isActive: false },
    });
    expect(writeAuditMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "WORKER_DEACTIVATED",
        entityType: "WORKER",
        entityId: "w-1",
      })
    );
  });

  it("không làm gì khi không có quyền hoặc không tìm thấy nhân công", async () => {
    requireRoleMock.mockResolvedValue(null);
    await toggleWorkerActiveAction(workerForm({ workerId: "w-1", nextActive: "true" }));
    expect(prismaMock.worker.update).not.toHaveBeenCalled();

    requireRoleMock.mockResolvedValue(director);
    prismaMock.worker.findUnique.mockResolvedValue(null);
    await toggleWorkerActiveAction(workerForm({ workerId: "w-404", nextActive: "true" }));
    expect(prismaMock.worker.update).not.toHaveBeenCalled();
  });
});
