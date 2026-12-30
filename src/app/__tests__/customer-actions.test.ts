import { beforeEach, describe, expect, it, vi } from "vitest";

const { prismaMock, requireRoleMock, writeAuditMock, revalidatePathMock } = vi.hoisted(() => ({
  prismaMock: {
    customer: { findUnique: vi.fn(), update: vi.fn(), create: vi.fn() },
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

import { createCustomerAction, updateCustomerAction } from "../workforce-actions";

const directorUser = { id: "u-dir", name: "Giám đốc", email: "dir@erpirr.vn", role: "DIRECTOR" };
const salesUser = { id: "u-sales", name: "Kinh doanh", email: "sales@erpirr.vn", role: "SALES" };
const pmUser = { id: "u-pm", name: "Chỉ huy trưởng", email: "pm@erpirr.vn", role: "PM_SITE" };

const existingCustomer = {
  id: "cus-1",
  code: "KH-001",
  name: "Công ty Cũ",
  customerType: "CONTRACTOR",
  phone: "0900000000",
  email: "old@example.com",
  taxCode: "0312345678",
  billingAddress: "123 Cũ",
  creditLimit: 10_000_000,
};

function customerForm(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [key, value] of Object.entries(fields)) fd.set(key, value);
  return fd;
}

const validUpdateFields: Record<string, string> = {
  id: "cus-1",
  name: "  Công ty Mới  ",
  customerType: "FARM",
  phone: "",
  email: " new@example.com ",
  taxCode: "",
  billingAddress: "  456 Mới ",
  creditLimit: "25000000",
};

beforeEach(() => {
  vi.resetAllMocks();
  requireRoleMock.mockResolvedValue(directorUser);
});

describe("updateCustomerAction", () => {
  it("chặn vai trò không phải Giám đốc/Kinh doanh", async () => {
    requireRoleMock.mockResolvedValue(null);

    const result = await updateCustomerAction(customerForm(validUpdateFields));

    expect(requireRoleMock).toHaveBeenCalledWith(["DIRECTOR", "SALES"]);
    expect(result).toEqual({
      ok: false,
      error: "Bạn không có quyền thực hiện thao tác này với vai trò hiện tại.",
    });
    expect(prismaMock.customer.findUnique).not.toHaveBeenCalled();
  });

  it("Giám đốc (CEO) sửa được khách hàng: trim dữ liệu, chuẩn hóa rỗng thành null, ghi AuditLog", async () => {
    requireRoleMock.mockResolvedValue(directorUser);
    prismaMock.customer.findUnique.mockResolvedValue(existingCustomer);
    const expectedData = {
      name: "Công ty Mới",
      customerType: "FARM",
      phone: null,
      email: "new@example.com",
      taxCode: null,
      billingAddress: "456 Mới",
      creditLimit: 25_000_000,
    };
    prismaMock.customer.update.mockResolvedValue({
      ...existingCustomer,
      ...expectedData,
    });

    const result = await updateCustomerAction(customerForm(validUpdateFields));

    expect(result).toEqual({ ok: true });
    expect(prismaMock.customer.findUnique).toHaveBeenCalledWith({ where: { id: "cus-1" } });
    expect(prismaMock.customer.update).toHaveBeenCalledWith({
      where: { id: "cus-1" },
      data: expectedData,
    });
    expect(writeAuditMock).toHaveBeenCalledTimes(1);
    expect(writeAuditMock.mock.calls[0][0]).toMatchObject({
      action: "CUSTOMER_UPDATED",
      entityType: "CUSTOMER",
      entityId: "cus-1",
      actor: directorUser,
      metadata: {
        code: "KH-001",
        before: expect.objectContaining({ name: "Công ty Cũ", creditLimit: 10_000_000 }),
        after: expect.objectContaining({ name: "Công ty Mới", creditLimit: 25_000_000 }),
      },
    });
    expect(revalidatePathMock).toHaveBeenCalledWith("/projects");
    expect(revalidatePathMock).toHaveBeenCalledWith("/");
  });

  it("Kinh doanh (SALES) cũng được phép sửa khách hàng", async () => {
    requireRoleMock.mockResolvedValue(salesUser);
    prismaMock.customer.findUnique.mockResolvedValue(existingCustomer);
    prismaMock.customer.update.mockResolvedValue({
      ...existingCustomer,
      name: "Công ty Mới",
    });

    const result = await updateCustomerAction(
      customerForm({ ...validUpdateFields, creditLimit: "" })
    );

    expect(result).toEqual({ ok: true });
    expect(prismaMock.customer.update).toHaveBeenCalledWith({
      where: { id: "cus-1" },
      data: expect.objectContaining({ creditLimit: 0 }),
    });
  });

  it("báo lỗi khi không tìm thấy khách hàng", async () => {
    prismaMock.customer.findUnique.mockResolvedValue(null);

    const result = await updateCustomerAction(customerForm(validUpdateFields));

    expect(result).toEqual({ ok: false, error: "Không tìm thấy khách hàng" });
    expect(prismaMock.customer.update).not.toHaveBeenCalled();
    expect(writeAuditMock).not.toHaveBeenCalled();
  });

  it("validate dữ liệu trước khi chạm DB", async () => {
    const missingId = await updateCustomerAction(
      customerForm({ ...validUpdateFields, id: "  " })
    );
    expect(missingId).toEqual({ ok: false, error: "Thiếu thông tin khách hàng cần sửa" });

    const badEmail = await updateCustomerAction(
      customerForm({ ...validUpdateFields, email: "khong-phai-email" })
    );
    expect(badEmail).toEqual({ ok: false, error: "Email không hợp lệ" });

    const shortName = await updateCustomerAction(
      customerForm({ ...validUpdateFields, name: "A" })
    );
    expect(shortName).toEqual({ ok: false, error: "Nhập tên khách hàng / chủ đầu tư" });

    const negativeCredit = await updateCustomerAction(
      customerForm({ ...validUpdateFields, creditLimit: "-5" })
    );
    expect(negativeCredit).toEqual({ ok: false, error: "Hạn mức công nợ không được âm" });

    const badType = await updateCustomerAction(
      customerForm({ ...validUpdateFields, customerType: "KHONG_CO" })
    );
    expect(badType.ok).toBe(false);

    expect(prismaMock.customer.findUnique).not.toHaveBeenCalled();
    expect(prismaMock.customer.update).not.toHaveBeenCalled();
  });
});

describe("createCustomerAction", () => {
  it("Giám đốc tạo khách hàng mới với đủ trường và ghi AuditLog", async () => {
    requireRoleMock.mockResolvedValue(directorUser);
    prismaMock.docSequence.upsert.mockResolvedValue({ value: 3 });
    prismaMock.customer.create.mockImplementation(
      async ({ data }: { data: Record<string, unknown> }) => ({ id: "cus-new", ...data })
    );

    const result = await createCustomerAction(
      customerForm({
        name: "  Chủ trang trại A ",
        customerType: "FARM",
        phone: "0912345678",
        email: "",
        taxCode: "0311111111",
        billingAddress: "Đồng Tháp",
        creditLimit: "5000000",
      })
    );

    expect(result).toEqual({ ok: true });
    expect(prismaMock.customer.create).toHaveBeenCalledWith({
      data: {
        code: "KH-003",
        name: "Chủ trang trại A",
        customerType: "FARM",
        phone: "0912345678",
        email: null,
        taxCode: "0311111111",
        billingAddress: "Đồng Tháp",
        creditLimit: 5_000_000,
      },
    });
    expect(writeAuditMock.mock.calls[0][0]).toMatchObject({
      action: "CUSTOMER_CREATED",
      entityType: "CUSTOMER",
      entityId: "cus-new",
    });
  });

  it("từ chối người dùng không có quyền", async () => {
    requireRoleMock.mockResolvedValue(null);

    const result = await createCustomerAction(
      customerForm({ name: "Khách lạ", customerType: "INDIVIDUAL" })
    );

    expect(result.ok).toBe(false);
    expect(prismaMock.customer.create).not.toHaveBeenCalled();
  });
});
