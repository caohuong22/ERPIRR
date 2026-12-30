import { beforeEach, describe, expect, it, vi } from "vitest";

const { prismaMock, requireRoleMock, writeAuditMock, revalidatePathMock, hashPasswordMock } =
  vi.hoisted(() => ({
    prismaMock: {
      user: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
    },
    requireRoleMock: vi.fn(),
    writeAuditMock: vi.fn(),
    revalidatePathMock: vi.fn(),
    hashPasswordMock: vi.fn((pw: string) => `hashed:${pw}`),
  }));

vi.mock("next/cache", () => ({ revalidatePath: revalidatePathMock }));
vi.mock("@/lib/auth", () => ({
  requireRole: requireRoleMock,
  ACCESS_DENIED_MESSAGE: "Bạn không có quyền thực hiện thao tác này với vai trò hiện tại.",
}));
vi.mock("@/lib/audit", () => ({ writeAudit: writeAuditMock }));
vi.mock("@/lib/db", () => ({ prisma: prismaMock }));
vi.mock("@/lib/password", () => ({ hashPassword: hashPasswordMock }));

import {
  createUserAction,
  deleteUserAction,
  toggleUserActiveAction,
  updateUserAction,
} from "../user-actions";

const director = { id: "u-dir", name: "Phạm Anh Dũng", email: "director@erpirr.vn", role: "DIRECTOR" };
const existing = {
  id: "u-design",
  name: "Trần Quốc Bảo",
  email: "design@erpirr.vn",
  role: "DESIGN",
  isActive: true,
  sessionVersion: 0,
};

function fd(fields: Record<string, string>) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  return form;
}

beforeEach(() => {
  vi.resetAllMocks();
  requireRoleMock.mockResolvedValue(director);
  hashPasswordMock.mockImplementation((pw: string) => `hashed:${pw}`);
});

describe("createUserAction", () => {
  it("chặn vai trò không phải Giám đốc", async () => {
    requireRoleMock.mockResolvedValue(null);
    const res = await createUserAction(
      fd({ name: "Nguyễn Văn A", email: "a@erpirr.vn", role: "PM_SITE", password: "12345678" })
    );
    expect(requireRoleMock).toHaveBeenCalledWith(["DIRECTOR"]);
    expect(res.ok).toBe(false);
    expect(prismaMock.user.create).not.toHaveBeenCalled();
  });

  it("tạo nhân viên mới: hạ email, băm mật khẩu, ghi AuditLog", async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    prismaMock.user.create.mockImplementation(
      async ({ data }: { data: Record<string, unknown> }) => ({ id: "u-new", ...data })
    );

    const res = await createUserAction(
      fd({
        name: "  Nguyễn Văn A  ",
        email: "  A.NEW@ERPIRR.VN ",
        role: "PM_SITE",
        password: "matkhau123",
      })
    );

    expect(res.ok).toBe(true);
    expect(hashPasswordMock).toHaveBeenCalledWith("matkhau123");
    expect(prismaMock.user.create).toHaveBeenCalledWith({
      data: {
        name: "Nguyễn Văn A",
        email: "a.new@erpirr.vn",
        role: "PM_SITE",
        passwordHash: "hashed:matkhau123",
        isActive: true,
      },
    });
    expect(writeAuditMock).toHaveBeenCalledWith(
      expect.objectContaining({ action: "USER_CREATED", entityType: "USER", entityId: "u-new" })
    );
  });

  it("chặn email trùng", async () => {
    prismaMock.user.findUnique.mockResolvedValue(existing);
    const res = await createUserAction(
      fd({ name: "Trùng", email: "design@erpirr.vn", role: "DESIGN", password: "12345678" })
    );
    expect(res).toEqual({ ok: false, error: "Email này đã được dùng cho một tài khoản khác." });
    expect(prismaMock.user.create).not.toHaveBeenCalled();
  });

  it("validate họ tên, email, vai trò, mật khẩu", async () => {
    expect(
      (await createUserAction(fd({ name: "A", email: "a@b.vn", role: "PM_SITE", password: "12345678" })))
        .ok
    ).toBe(false);
    expect(
      (await createUserAction(fd({ name: "Nguyễn A", email: "khong-phai-email", role: "PM_SITE", password: "12345678" })))
        .ok
    ).toBe(false);
    expect(
      (await createUserAction(fd({ name: "Nguyễn A", email: "a@b.vn", role: "KHONG_CO", password: "12345678" })))
        .ok
    ).toBe(false);
    expect(
      await createUserAction(fd({ name: "Nguyễn A", email: "a@b.vn", role: "PM_SITE", password: "123" }))
    ).toEqual({ ok: false, error: "Mật khẩu tối thiểu 8 ký tự" });
    expect(prismaMock.user.create).not.toHaveBeenCalled();
  });
});

describe("updateUserAction", () => {
  it("cập nhật họ tên/email/vai trò không đổi mật khẩu thì không tăng sessionVersion", async () => {
    prismaMock.user.findUnique.mockResolvedValueOnce(existing);
    prismaMock.user.update.mockImplementation(
      async ({ data }: { data: Record<string, unknown> }) => ({ ...existing, ...data })
    );

    const res = await updateUserAction(
      fd({ id: "u-design", name: "Trần Quốc Bảo Mới", email: "design.new@erpirr.vn", role: "PM_SITE" })
    );

    expect(res.ok).toBe(true);
    expect(prismaMock.user.update).toHaveBeenCalledWith({
      where: { id: "u-design" },
      data: { name: "Trần Quốc Bảo Mới", email: "design.new@erpirr.vn", role: "PM_SITE" },
    });
    expect(hashPasswordMock).not.toHaveBeenCalled();
    expect(writeAuditMock.mock.calls[0][0]).toMatchObject({
      action: "USER_UPDATED",
      entityId: "u-design",
      metadata: expect.objectContaining({ passwordChanged: false }),
    });
  });

  it("đổi mật khẩu: băm mật khẩu mới và tăng sessionVersion để đăng xuất phiên cũ", async () => {
    prismaMock.user.findUnique.mockResolvedValueOnce(existing);
    prismaMock.user.update.mockImplementation(
      async ({ data }: { data: Record<string, unknown> }) => ({ ...existing, ...data })
    );

    const res = await updateUserAction(
      fd({
        id: "u-design",
        name: "Trần Quốc Bảo",
        email: "design@erpirr.vn",
        role: "DESIGN",
        newPassword: "matkhauMoi123",
      })
    );

    expect(res.ok).toBe(true);
    expect(prismaMock.user.update).toHaveBeenCalledWith({
      where: { id: "u-design" },
      data: {
        name: "Trần Quốc Bảo",
        email: "design@erpirr.vn",
        role: "DESIGN",
        passwordHash: "hashed:matkhauMoi123",
        sessionVersion: { increment: 1 },
      },
    });
    expect(res.message).toContain("Mật khẩu đã được đổi");
  });

  it("chặn mật khẩu mới dưới 8 ký tự", async () => {
    const res = await updateUserAction(
      fd({ id: "u-design", name: "Trần Quốc Bảo", email: "design@erpirr.vn", role: "DESIGN", newPassword: "123" })
    );
    expect(res).toEqual({ ok: false, error: "Mật khẩu mới tối thiểu 8 ký tự" });
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it("chặn Giám đốc tự đổi vai trò của chính mình", async () => {
    prismaMock.user.findUnique.mockResolvedValueOnce({ ...existing, id: director.id, role: "DIRECTOR" });

    const res = await updateUserAction(
      fd({ id: director.id, name: director.name, email: director.email, role: "SALES" })
    );

    expect(res).toEqual({ ok: false, error: "Không thể tự đổi vai trò của chính mình." });
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it("chặn đổi sang email đã có người khác dùng", async () => {
    prismaMock.user.findUnique
      .mockResolvedValueOnce(existing)
      .mockResolvedValueOnce({ id: "u-other", email: "sales@erpirr.vn" });

    const res = await updateUserAction(
      fd({ id: "u-design", name: "Trần Quốc Bảo", email: "sales@erpirr.vn", role: "DESIGN" })
    );
    expect(res).toEqual({ ok: false, error: "Email này đã được dùng cho một tài khoản khác." });
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it("báo lỗi khi không tìm thấy nhân viên", async () => {
    prismaMock.user.findUnique.mockResolvedValueOnce(null);
    const res = await updateUserAction(
      fd({ id: "u-404", name: "Không Có", email: "x@erpirr.vn", role: "DESIGN" })
    );
    expect(res).toEqual({ ok: false, error: "Không tìm thấy nhân viên" });
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });
});

describe("toggleUserActiveAction", () => {
  it("tạm ngưng tài khoản: isActive=false, tăng sessionVersion, ghi AuditLog", async () => {
    prismaMock.user.findUnique.mockResolvedValue(existing);
    const res = await toggleUserActiveAction(fd({ id: "u-design", nextActive: "false" }));
    expect(res.ok).toBe(true);
    expect(prismaMock.user.update).toHaveBeenCalledWith({
      where: { id: "u-design" },
      data: { isActive: false, sessionVersion: { increment: 1 } },
    });
    expect(writeAuditMock.mock.calls[0][0]).toMatchObject({ action: "USER_DEACTIVATED" });
  });

  it("kích hoạt lại tài khoản không tăng sessionVersion", async () => {
    prismaMock.user.findUnique.mockResolvedValue({ ...existing, isActive: false });
    const res = await toggleUserActiveAction(fd({ id: "u-design", nextActive: "true" }));
    expect(res.ok).toBe(true);
    expect(prismaMock.user.update).toHaveBeenCalledWith({
      where: { id: "u-design" },
      data: { isActive: true },
    });
    expect(writeAuditMock.mock.calls[0][0]).toMatchObject({ action: "USER_ACTIVATED" });
  });

  it("chặn tự khoá chính mình", async () => {
    const res = await toggleUserActiveAction(fd({ id: director.id, nextActive: "false" }));
    expect(res).toEqual({ ok: false, error: "Không thể tự khoá tài khoản của chính mình." });
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });
});

describe("deleteUserAction", () => {
  it("xoá cứng khi nhân viên chưa có dữ liệu ví tạm ứng", async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      ...existing,
      wallet: {
        _count: { transactions: 0, advanceRequests: 0, expenseClaims: 0, transfersOut: 0, transfersIn: 0 },
      },
    });

    const res = await deleteUserAction(fd({ id: "u-design" }));

    expect(res).toMatchObject({ ok: true, mode: "deleted" });
    expect(prismaMock.user.delete).toHaveBeenCalledWith({ where: { id: "u-design" } });
    expect(prismaMock.user.update).not.toHaveBeenCalled();
    expect(writeAuditMock.mock.calls[0][0]).toMatchObject({ action: "USER_DELETED" });
  });

  it("có dữ liệu ví tạm ứng thì không xoá cứng mà chuyển sang tạm ngưng", async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      ...existing,
      wallet: {
        _count: { transactions: 2, advanceRequests: 0, expenseClaims: 0, transfersOut: 0, transfersIn: 0 },
      },
    });

    const res = await deleteUserAction(fd({ id: "u-design" }));

    expect(res).toMatchObject({ ok: true, mode: "deactivated" });
    expect(prismaMock.user.delete).not.toHaveBeenCalled();
    expect(prismaMock.user.update).toHaveBeenCalledWith({
      where: { id: "u-design" },
      data: { isActive: false, sessionVersion: { increment: 1 } },
    });
    expect(writeAuditMock.mock.calls[0][0]).toMatchObject({ action: "USER_DEACTIVATED" });
  });

  it("chặn tự xoá chính mình và báo lỗi khi không tìm thấy", async () => {
    expect(await deleteUserAction(fd({ id: director.id }))).toEqual({
      ok: false,
      error: "Không thể xoá tài khoản của chính mình.",
    });
    prismaMock.user.findUnique.mockResolvedValueOnce(null);
    expect(await deleteUserAction(fd({ id: "u-404" }))).toEqual({
      ok: false,
      error: "Không tìm thấy nhân viên",
    });
    expect(prismaMock.user.delete).not.toHaveBeenCalled();
  });
});
