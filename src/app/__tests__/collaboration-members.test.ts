import { beforeEach, describe, expect, it, vi } from "vitest";

const { prismaMock, requireRoleMock, writeAuditMock, revalidatePathMock, canManageMock } =
  vi.hoisted(() => ({
    prismaMock: {
      project: { findUnique: vi.fn() },
      user: { findUnique: vi.fn() },
      projectMember: { findUnique: vi.fn(), update: vi.fn(), create: vi.fn(), delete: vi.fn() },
    },
    requireRoleMock: vi.fn(),
    writeAuditMock: vi.fn(),
    revalidatePathMock: vi.fn(),
    canManageMock: vi.fn(),
  }));

vi.mock("next/cache", () => ({ revalidatePath: revalidatePathMock }));
vi.mock("@/lib/auth", () => ({
  requireRole: requireRoleMock,
  ACCESS_DENIED_MESSAGE: "Bạn không có quyền thực hiện thao tác này với vai trò hiện tại.",
}));
vi.mock("@/lib/audit", () => ({ writeAudit: writeAuditMock }));
vi.mock("@/lib/db", () => ({ prisma: prismaMock }));
vi.mock("@/lib/project-access", () => ({
  canAccessProject: vi.fn().mockResolvedValue(true),
  canManageProjectMembers: canManageMock,
}));
vi.mock("@/lib/queries/erp-queries", () => ({ getProjectDrawerData: vi.fn() }));

import { assignProjectMemberAction, removeProjectMemberAction } from "../collaboration-actions";

const director = { id: "u-dir", name: "Phạm Anh Dũng (Giám đốc)", email: "dir@erpirr.vn", role: "DIRECTOR" };
const pm = { id: "u-pm", name: "Nguyễn Minh Tuấn (CHT)", email: "pm@erpirr.vn", role: "PM_SITE" };
const targetUser = { id: "u-design", name: "Trần Quốc Bảo (KS Thiết kế)", isActive: true };

function fd(fields: Record<string, string>) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  return form;
}

beforeEach(() => {
  vi.resetAllMocks();
  requireRoleMock.mockResolvedValue(director);
  canManageMock.mockResolvedValue(true);
  prismaMock.project.findUnique.mockResolvedValue({ id: "p1", code: "HN-26-001", name: "HTMP" });
  prismaMock.user.findUnique.mockResolvedValue(targetUser);
});

describe("assignProjectMemberAction", () => {
  it("phân công mới khi người dùng chưa có trong dự án", async () => {
    prismaMock.projectMember.findUnique.mockResolvedValue(null);
    prismaMock.projectMember.create.mockResolvedValue({ id: "pm-new" });

    const res = await assignProjectMemberAction(
      fd({ projectId: "p1", userId: "u-design", roleInProject: "DESIGN", note: "  Phụ trách BOQ  " })
    );

    expect(res).toEqual({ ok: true });
    expect(prismaMock.projectMember.create).toHaveBeenCalledWith({
      data: {
        projectId: "p1",
        userId: "u-design",
        roleInProject: "DESIGN",
        note: "Phụ trách BOQ",
        addedBy: director.name,
      },
    });
    expect(prismaMock.projectMember.update).not.toHaveBeenCalled();
    expect(writeAuditMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "PROJECT_MEMBER_ASSIGNED",
        entityType: "PROJECT_MEMBER",
        entityId: "pm-new",
        projectId: "p1",
      })
    );
  });

  it("cập nhật vai trò & ghi chú khi người dùng đã được phân công", async () => {
    prismaMock.projectMember.findUnique.mockResolvedValue({ id: "pm-1" });
    prismaMock.projectMember.update.mockResolvedValue({ id: "pm-1" });

    const res = await assignProjectMemberAction(
      fd({ projectId: "p1", userId: "u-design", roleInProject: "PM", note: "" })
    );

    expect(res).toEqual({ ok: true });
    expect(prismaMock.projectMember.update).toHaveBeenCalledWith({
      where: { id: "pm-1" },
      data: { roleInProject: "PM", note: null },
    });
    expect(prismaMock.projectMember.create).not.toHaveBeenCalled();
    expect(writeAuditMock).toHaveBeenCalledWith(
      expect.objectContaining({ action: "PROJECT_MEMBER_UPDATED", entityId: "pm-1" })
    );
  });

  it("chặn PM_SITE không phải PM của dự án", async () => {
    requireRoleMock.mockResolvedValue(pm);
    canManageMock.mockResolvedValue(false);

    const res = await assignProjectMemberAction(
      fd({ projectId: "p1", userId: "u-design", roleInProject: "DESIGN" })
    );

    expect(res.ok).toBe(false);
    expect(res.error).toContain("Chỉ Giám đốc hoặc PM");
    expect(prismaMock.projectMember.create).not.toHaveBeenCalled();
    expect(prismaMock.projectMember.update).not.toHaveBeenCalled();
  });

  it("chặn người dùng không thuộc DIRECTOR/PM_SITE", async () => {
    requireRoleMock.mockResolvedValue(null);

    const res = await assignProjectMemberAction(
      fd({ projectId: "p1", userId: "u-design", roleInProject: "DESIGN" })
    );

    expect(res.ok).toBe(false);
    expect(prismaMock.project.findUnique).not.toHaveBeenCalled();
  });

  it("validate dữ liệu đầu vào", async () => {
    const missingUser = await assignProjectMemberAction(
      fd({ projectId: "p1", userId: "", roleInProject: "DESIGN" })
    );
    expect(missingUser).toEqual({ ok: false, error: "Chọn kỹ sư / thành viên" });

    const badRole = await assignProjectMemberAction(
      fd({ projectId: "p1", userId: "u-design", roleInProject: "BOSS" })
    );
    expect(badRole.ok).toBe(false);

    const longNote = await assignProjectMemberAction(
      fd({ projectId: "p1", userId: "u-design", roleInProject: "DESIGN", note: "x".repeat(301) })
    );
    expect(longNote).toEqual({ ok: false, error: "Ghi chú tối đa 300 ký tự" });

    expect(prismaMock.projectMember.create).not.toHaveBeenCalled();
  });
});

describe("removeProjectMemberAction", () => {
  it("Giám đốc gỡ phân công thành công và ghi AuditLog", async () => {
    prismaMock.projectMember.findUnique.mockResolvedValue({
      id: "pm-1",
      userId: "u-design",
      roleInProject: "DESIGN",
      user: { name: "Trần Quốc Bảo (KS Thiết kế)" },
      project: { id: "p1", code: "HN-26-001" },
    });

    const res = await removeProjectMemberAction(fd({ memberId: "pm-1" }));

    expect(res).toEqual({ ok: true });
    expect(prismaMock.projectMember.delete).toHaveBeenCalledWith({ where: { id: "pm-1" } });
    expect(writeAuditMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "PROJECT_MEMBER_REMOVED",
        entityType: "PROJECT_MEMBER",
        entityId: "pm-1",
        projectId: "p1",
      })
    );
    expect(revalidatePathMock).toHaveBeenCalledWith("/projects");
  });

  it("chặn PM_SITE không phải PM của dự án gỡ thành viên", async () => {
    requireRoleMock.mockResolvedValue(pm);
    canManageMock.mockResolvedValue(false);
    prismaMock.projectMember.findUnique.mockResolvedValue({
      id: "pm-1",
      userId: "u-design",
      roleInProject: "DESIGN",
      user: { name: "Trần Quốc Bảo (KS Thiết kế)" },
      project: { id: "p1", code: "HN-26-001" },
    });

    const res = await removeProjectMemberAction(fd({ memberId: "pm-1" }));

    expect(res.ok).toBe(false);
    expect(prismaMock.projectMember.delete).not.toHaveBeenCalled();
  });

  it("báo lỗi khi không tìm thấy phân công hoặc thiếu memberId", async () => {
    expect(await removeProjectMemberAction(fd({ memberId: "" }))).toEqual({
      ok: false,
      error: "Thiếu thành viên cần xóa",
    });
    prismaMock.projectMember.findUnique.mockResolvedValue(null);
    expect(await removeProjectMemberAction(fd({ memberId: "pm-404" }))).toEqual({
      ok: false,
      error: "Không tìm thấy phân công",
    });
    expect(prismaMock.projectMember.delete).not.toHaveBeenCalled();
  });
});
