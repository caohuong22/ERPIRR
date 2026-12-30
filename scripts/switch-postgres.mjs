import { copyFileSync, readFileSync, writeFileSync } from "node:fs";

const schemaPath = "prisma/schema.prisma";
const mode = process.argv[2] || "status";
const current = readFileSync(schemaPath, "utf8");
const match = /datasource db \{[\s\S]*?provider\s*=\s*"(sqlite|postgresql)"/.exec(current);
const currentProvider = match?.[1];

if (!currentProvider) {
  console.error("Không tìm thấy datasource provider trong prisma/schema.prisma");
  process.exit(1);
}

if (mode === "status") {
  console.log(`Provider hiện tại: ${currentProvider}`);
  console.log("Dùng: node scripts/switch-postgres.mjs postgres | sqlite");
  process.exit(0);
}

if (mode !== "postgres" && mode !== "sqlite") {
  console.error("Tham số hợp lệ: status | postgres | sqlite");
  process.exit(1);
}

if (currentProvider === mode) {
  console.log(`Schema đã dùng provider "${mode}" — không cần đổi.`);
  process.exit(0);
}

copyFileSync(schemaPath, `${schemaPath}.bak`);
const next = current.replace(
  `datasource db {\n  provider = "${currentProvider}"`,
  `datasource db {\n  provider = "${mode}"`
);
if (next === current) {
  // fallback khi khoảng trắng khác
  const replaced = current.replace(
    new RegExp(`(datasource db \\{[\\s\\S]*?provider\\s*=\\s*")${currentProvider}(")`),
    `$1${mode}$2`
  );
  writeFileSync(schemaPath, replaced);
} else {
  writeFileSync(schemaPath, next);
}

console.log(`Đã đổi provider: ${currentProvider} → ${mode} (bản gốc lưu tại ${schemaPath}.bak).`);
if (mode === "postgres") {
  console.log(`
Bước tiếp theo:
  1. Đặt DATABASE_URL="postgresql://user:password@host:5432/erpirr?schema=public" trong .env
  2. npx prisma db push          (hoặc prisma migrate deploy nếu có migration)
  3. npm run db:seed             (chỉ với dữ liệu mẫu; dữ liệu thật cần ETL riêng)
  4. npm run build && npm run start
Lưu ý: bước 1 giữ nguyên kiểu Float; bước 2 (Decimal/BigInt) làm riêng sau khi đã chạy ổn.
`);
} else {
  console.log(`
Bước tiếp theo: đặt DATABASE_URL="file:./dev.db" trong .env rồi chạy npx prisma db push.`);
}
