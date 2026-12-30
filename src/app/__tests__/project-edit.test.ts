import { beforeEach, describe, expect, it, vi } from "vitest";

const { prismaMock, txMock, requireRoleMock, writeAuditMock, revalidatePathMock } = vi.hoisted(() => {
  const txMock = {
    project: { update: vi.fn() },
  };
  const prismaMock = {
    project: { findUnique: vi.fn() },
    province: { findUnique: vi.fn() },
    commune: { findUnique: vi.fn() },
    customer: { findUnique: vi.fn() },
    projectMember: { findUnique: vi.fn() },
    $transaction: vi.fn(),
  };
  return {
    prismaMock,
    txMock,
    requireRoleMock: vi.fn(),
    writeAuditMock: vi.fn(),
    revalidatePathMock: vi.fn(),
  };
});

vi.mock("next/cache", () => ({ revalidatePath: revalidatePathMock }));
vi.mock("@/lib/auth", () => ({
  requireRole: requireRoleMock,
  ACCESS_DENIED_MESSAGE: "Bạn không có quyền thực hiện thao tác này với vai trò hiện tại.",
}));
vi.mock("@/lib/audit", () => ({ writeAudit: writeAuditMock }));
vi.mock("@/lib/db", () => ({ prisma: prismaMock }));

import { updateProjectAction } from "../actions";

const director = { id: "u-dir", name: "Phạm Anh Dũng (Giám đốc)", email: "dir@erpirr.vn", role: "DIRECTOR" };
const sales = { id: "u-sales", name: "Nguyễn Thu Hà (Kinh doanh)", email: "sales@erpirr.vn", role: "SALES" };
const pm = { id: "u-pm", name: "Nguyễn Minh Tuấn (CHT)", email: "pm@erpirr.vn", role: "PM_SITE" };

const existingProject = {
  id: "proj-1",
  code: "HN-26-001",
  name: "HỆ THỐNG TƯỚI HTMP",
  customerId: "cus-1",
  segment: "LANDSCAPE",
  status: "SURVEYING",
  siteAddress: "Địa chỉ cũ",
  provinceCode: 1,
  communeCode: 10,
  addressDetail: "Số 1",
  lat: 21.0,
  lng: 105.8,
  siteRadiusM: 500,
  totalAreaM2: 1000,
  pmName: "PM cũ",
  designEngineerName: null,
  startDate: null as Date | null,
  targetEndDate: null as Date | null,
};

const province = { code: 1, name: "Thành phố Hà Nội", shortCode: "HN" };
const commune = { code: 10, name: "Phường Hoàn Kiếm", provinceCode: 1 };
const customer = { id: "cus-1", code: "KH-003", name: "Triệu Điền Thủ Đô" };

const baseFields: Record<string, string> = {
  id: "proj-1",
  name: "  Hệ thống tưới mới  ",
  customerId: "cus-1",
  segment: "AGRICULTURE",
  status: "EXECUTING",
  provinceCode: "1",
  communeCode: "10",
  addressDetail: "  12 Đường mới ",
  lat: "",
  lng: "",
  siteRadiusM: "800",
  totalAreaM2: "2500",
  pmName: "  Nguyễn PM ",
  designEngineerName: "  Trần KS ",
  startDate: "2027-01-05",
  targetEndDate: "2027-02-15",
  siteAddress: "  Địa chỉ mới ",
};

function projectForm(overrides: Record<string, string> = {}) {
  const fd = new FormData();
  for (const [key, value] of Object.entries({ ...baseFields, ...overrides })) fd.set(key, value);
  return fd;
}

beforeEach(() => {
  vi.resetAllMocks();
  requireRoleMock.mockResolvedValue(director);
  prismaMock.$transaction.mockImplementation(
    async (cb: (tx: typeof txMock) => Promise<unknown>) => cb(txMock)
  );
  prismaMock.project.findUnique.mockResolvedValue(existingProject);
  prismaMock.province.findUnique.mockResolvedValue(province);
  prismaMock.commune.findUnique.mockResolvedValue(commune);
  prismaMock.customer.findUnique.mockResolvedValue(customer);
  txMock.project.update.mockImplementation(
    async ({ data }: { where: { id: string }; data: Record<string, unknown> }) => ({
      ...existingProject,
      ...data,
    })
  );
});

describe("updateProjectAction", () => {
  it("chặn vai trò không nằm trong DIRECTOR/SALES/PM_SITE", async () => {
    requireRoleMock.mockResolvedValue(null);

    const result = await updateProjectAction(projectForm());

    expect(requireRoleMock).toHaveBeenCalledWith(["DIRECTOR", "SALES", "PM_SITE"]);
    expect(result).toEqual({
      ok: false,
      error: "Bạn không có quyền thực hiện thao tác này với vai trò hiện tại.",
    });
    expect(prismaMock.project.findUnique).not.toHaveBeenCalled();
  });

  it("Giám đốc (CEO) cập nhật được mọi thông tin dự án và ghi AuditLog trước/sau", async () => {
    const result = await updateProjectAction(projectForm());

    expect(result).toEqual({ ok: true });
    expect(prismaMock.project.findUnique).toHaveBeenCalledWith({ where: { id: "proj-1" } });
    expect(txMock.project.update).toHaveBeenCalledWith({
      where: { id: "proj-1" },
      data: {
        name: "Hệ thống tưới mới",
        customerId: "cus-1",
        segment: "AGRICULTURE",
        status: "EXECUTING",
        siteAddress: "Địa chỉ mới",
        provinceCode: 1,
        communeCode: 10,
        addressDetail: "12 Đường mới",
        lat: null,
        lng: null,
        siteRadiusM: 800,
        totalAreaM2: 2500,
        pmName: "Nguyễn PM",
        designEngineerName: "Trần KS",
        startDate: new Date("2027-01-05"),
        targetEndDate: new Date("2027-02-15"),
      },
    });
    expect(writeAuditMock).toHaveBeenCalledWith(
      expect.objectContaining({
        actor: director,
        action: "PROJECT_UPDATED",
        entityType: "PROJECT",
        entityId: "proj-1",
        projectId: "proj-1",
        metadata: expect.objectContaining({
          code: "HN-26-001",
          before: expect.objectContaining({
            name: "HỆ THỐNG TƯỚI HTMP",
            status: "SURVEYING",
            customerId: "cus-1",
          }),
          after: expect.objectContaining({
            name: "Hệ thống tưới mới",
            status: "EXECUTING",
            segment: "AGRICULTURE",
          }),
        }),
      }),
      txMock
    );
    expect(revalidatePathMock).toHaveBeenCalledWith("/projects");
    expect(revalidatePathMock).toHaveBeenCalledWith("/projects/proj-1");
  });

  it("cho phép Giám đốc đổi khách hàng của dự án sang khách hàng khác", async () => {
    prismaMock.customer.findUnique.mockResolvedValue({
      id: "cus-3",
      code: "KH-003",
      name: "Triệu Điền Thủ Đô",
    });

    const result = await updateProjectAction(projectForm({ customerId: "cus-3" }));

    expect(result).toEqual({ ok: true });
    expect(txMock.project.update).toHaveBeenCalledWith({
      where: { id: "proj-1" },
      data: expect.objectContaining({ customerId: "cus-3" }),
    });
  });

  it("Kinh doanh (SALES) cũng được sửa thông tin dự án", async () => {
    requireRoleMock.mockResolvedValue(sales);

    const result = await updateProjectAction(projectForm());

    expect(result).toEqual({ ok: true });
    expect(txMock.project.update).toHaveBeenCalledTimes(1);
  });

  it("PM_SITE chỉ được sửa dự án mình giữ vai trò PM trong ProjectMember", async () => {
    requireRoleMock.mockResolvedValue(pm);
    prismaMock.projectMember.findUnique.mockResolvedValueOnce({ roleInProject: "DESIGN" });

    const blocked = await updateProjectAction(projectForm());
    expect(blocked.ok).toBe(false);
    expect(blocked.error).toContain("PM phụ trách dự án");
    expect(prismaMock.project.findUnique).not.toHaveBeenCalled();

    prismaMock.projectMember.findUnique.mockResolvedValueOnce({ roleInProject: "PM" });
    const allowed = await updateProjectAction(projectForm());
    expect(allowed).toEqual({ ok: true });
    expect(prismaMock.projectMember.findUnique).toHaveBeenCalledWith({
      where: { projectId_userId: { projectId: "proj-1", userId: "u-pm" } },
      select: { roleInProject: true },
    });
  });

  it("báo lỗi khi không tìm thấy dự án / khách hàng / xã không thuộc tỉnh", async () => {
    prismaMock.project.findUnique.mockResolvedValueOnce(null);
    expect(await updateProjectAction(projectForm())).toEqual({
      ok: false,
      error: "Không tìm thấy dự án",
    });

    prismaMock.customer.findUnique.mockResolvedValueOnce(null);
    expect(await updateProjectAction(projectForm())).toEqual({
      ok: false,
      error: "Khách hàng không tồn tại",
    });

    prismaMock.commune.findUnique.mockResolvedValueOnce({ code: 99, provinceCode: 2 });
    expect(await updateProjectAction(projectForm())).toEqual({
      ok: false,
      error: "Xã/Phường không thuộc Tỉnh/Thành phố đã chọn",
    });

    prismaMock.province.findUnique.mockResolvedValueOnce(null);
    expect(await updateProjectAction(projectForm())).toEqual({
      ok: false,
      error: "Tỉnh/Thành phố không tồn tại",
    });

    expect(txMock.project.update).not.toHaveBeenCalled();
    expect(writeAuditMock).not.toHaveBeenCalled();
  });

  it("validate ngày tháng và dữ liệu bắt buộc", async () => {
    const shortName = await updateProjectAction(projectForm({ name: "AB" }));
    expect(shortName).toEqual({ ok: false, error: "Tên dự án tối thiểu 3 ký tự" });

    const badStatus = await updateProjectAction(projectForm({ status: "KHONG_CO" }));
    expect(badStatus.ok).toBe(false);

    const badStart = await updateProjectAction(projectForm({ startDate: "khong-phai-ngay" }));
    expect(badStart).toEqual({ ok: false, error: "Ngày bắt đầu không hợp lệ" });

    const badEnd = await updateProjectAction(projectForm({ targetEndDate: "abc" }));
    expect(badEnd).toEqual({ ok: false, error: "Ngày hoàn thành mục tiêu không hợp lệ" });

    const reversed = await updateProjectAction(
      projectForm({ startDate: "2027-03-01", targetEndDate: "2027-02-01" })
    );
    expect(reversed).toEqual({
      ok: false,
      error: "Ngày hoàn thành mục tiêu phải sau ngày bắt đầu",
    });

    expect(prismaMock.project.findUnique).not.toHaveBeenCalled();
  });
});
