import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/password";

async function main() {
  const email = (process.argv[2] ?? "").trim().toLowerCase();
  const password = process.argv[3] ?? "";
  if (!email || !password) {
    console.error("Cách dùng: npm run user:password -- <email> <mat-khau-moi>");
    process.exit(1);
  }
  if (password.length < 8) {
    console.error("Mật khẩu phải có ít nhất 8 ký tự.");
    process.exit(1);
  }
  const prisma = new PrismaClient();
  try {
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      console.error(`Không tìm thấy người dùng: ${email}`);
      process.exit(1);
    }
    await prisma.user.update({
      where: { id: user.id },
      // Tăng sessionVersion để đăng xuất mọi phiên đang hoạt động của tài khoản này
      data: { passwordHash: hashPassword(password), sessionVersion: { increment: 1 } },
    });
    await prisma.auditLog.create({
      data: {
        actorId: user.id,
        actorName: user.name,
        actorRole: user.role,
        action: "USER_PASSWORD_CHANGED",
        entityType: "USER",
        entityId: user.id,
        summary: `Đổi mật khẩu qua script quản trị cho ${email}`,
      },
    });
    console.log(`Đã cập nhật mật khẩu cho ${email} (${user.name}).`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
