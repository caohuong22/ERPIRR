import { beforeEach, describe, expect, it, vi } from "vitest";

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    projectMember: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
    },
  },
}));

vi.mock("@/lib/db", () => ({ prisma: prismaMock }));

import {
  canAccessProject,
  canManageProjectMembers,
  getAccessibleProjectIds,
  getProjectMemberRole,
  isProjectScopeExempt,
} from "../project-access";

beforeEach(() => {
  vi.resetAllMocks();
});

describe("project-access", () => {
  it("phân loại đúng vai trò điều phối toàn cục và vai trò hiện trường", () => {
    for (const role of ["DIRECTOR", "ACCOUNTING", "WAREHOUSE", "SALES"]) {
      expect(isProjectScopeExempt(role)).toBe(true);
    }
    for (const role of ["DESIGN", "PM_SITE", "OM_TECH", "UNKNOWN"]) {
      expect(isProjectScopeExempt(role)).toBe(false);
    }
  });

  it("vai trò điều phối xem được tất cả dự án mà không cần truy vấn ProjectMember", async () => {
    await expect(getAccessibleProjectIds({ id: "u1", role: "DIRECTOR" })).resolves.toBeNull();
    expect(prismaMock.projectMember.findMany).not.toHaveBeenCalled();

    await expect(canAccessProject({ id: "u1", role: "SALES" }, "p-bat-ky")).resolves.toBe(true);
    expect(prismaMock.projectMember.findUnique).not.toHaveBeenCalled();
  });

  it("vai trò hiện trường chỉ nhận danh sách dự án được phân công", async () => {
    prismaMock.projectMember.findMany.mockResolvedValue([
      { projectId: "p1" },
      { projectId: "p2" },
    ]);

    await expect(getAccessibleProjectIds({ id: "u-pm", role: "PM_SITE" })).resolves.toEqual([
      "p1",
      "p2",
    ]);
    expect(prismaMock.projectMember.findMany).toHaveBeenCalledWith({
      where: { userId: "u-pm" },
      select: { projectId: true },
    });
  });

  it("canAccessProject trả về đúng theo bản ghi thành viên dự án", async () => {
    prismaMock.projectMember.findUnique.mockResolvedValueOnce({ id: "pm-1" });
    await expect(canAccessProject({ id: "u-design", role: "DESIGN" }, "p1")).resolves.toBe(true);
    expect(prismaMock.projectMember.findUnique).toHaveBeenCalledWith({
      where: { projectId_userId: { projectId: "p1", userId: "u-design" } },
      select: { id: true },
    });

    prismaMock.projectMember.findUnique.mockResolvedValueOnce(null);
    await expect(canAccessProject({ id: "u-design", role: "DESIGN" }, "p2")).resolves.toBe(false);
  });

  it("getProjectMemberRole trả về vai trò trong dự án hoặc null", async () => {
    prismaMock.projectMember.findUnique.mockResolvedValueOnce({ roleInProject: "PM" });
    await expect(getProjectMemberRole("u-pm", "p1")).resolves.toBe("PM");

    prismaMock.projectMember.findUnique.mockResolvedValueOnce(null);
    await expect(getProjectMemberRole("u-pm", "p2")).resolves.toBeNull();
  });

  it("chỉ Giám đốc hoặc PM_SITE giữ vai trò PM trong dự án mới được quản lý thành viên", async () => {
    await expect(
      canManageProjectMembers({ id: "u-dir", role: "DIRECTOR" }, "p1")
    ).resolves.toBe(true);
    expect(prismaMock.projectMember.findUnique).not.toHaveBeenCalled();

    await expect(
      canManageProjectMembers({ id: "u-acc", role: "ACCOUNTING" }, "p1")
    ).resolves.toBe(false);
    await expect(
      canManageProjectMembers({ id: "u-om", role: "OM_TECH" }, "p1")
    ).resolves.toBe(false);

    prismaMock.projectMember.findUnique.mockResolvedValueOnce({ roleInProject: "PM" });
    await expect(
      canManageProjectMembers({ id: "u-pm", role: "PM_SITE" }, "p1")
    ).resolves.toBe(true);

    prismaMock.projectMember.findUnique.mockResolvedValueOnce({ roleInProject: "ENGINEER" });
    await expect(
      canManageProjectMembers({ id: "u-pm2", role: "PM_SITE" }, "p1")
    ).resolves.toBe(false);

    prismaMock.projectMember.findUnique.mockResolvedValueOnce(null);
    await expect(
      canManageProjectMembers({ id: "u-pm3", role: "PM_SITE" }, "p1")
    ).resolves.toBe(false);
  });
});
