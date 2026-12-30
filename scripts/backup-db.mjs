import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  createReadStream,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  unlinkSync,
} from "node:fs";
import path from "node:path";

function loadEnv() {
  try {
    const content = readFileSync(".env", "utf8");
    for (const line of content.split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*"?([^"\r\n]*)"?\s*$/.exec(line);
      if (m && !(m[1] in process.env)) process.env[m[1]] = m[2];
    }
  } catch {
    // .env không bắt buộc
  }
}

function timestamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

async function uploadToR2(filePath, fileName) {
  if (!(process.env.R2_BUCKET && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY && (process.env.R2_ENDPOINT || process.env.R2_ACCOUNT_ID))) {
    console.log("R2 chưa cấu hình — bỏ qua upload backup lên R2.");
    return;
  }
  try {
    const { S3Client, PutObjectCommand } = await import("@aws-sdk/client-s3");
    const endpoint = process.env.R2_ENDPOINT || `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
    const client = new S3Client({
      region: process.env.R2_REGION || "auto",
      endpoint,
      forcePathStyle: process.env.R2_FORCE_PATH_STYLE === "true",
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
      },
    });
    await client.send(
      new PutObjectCommand({
        Bucket: process.env.R2_BUCKET,
        Key: `backups/${fileName}`,
        Body: createReadStream(filePath),
        ContentType: "application/octet-stream",
      })
    );
    console.log(`Đã upload backup lên R2: backups/${fileName}`);
  } catch (error) {
    console.error("Upload backup lên R2 thất bại:", error?.message ?? error);
    process.exitCode = 1;
  }
}

function pruneOldBackups(dir, prefix, keep) {
  try {
    const files = readdirSync(dir)
      .filter((f) => f.startsWith(prefix) && !f.endsWith(".json"))
      .map((f) => ({ f, mtime: statSync(path.join(dir, f)).mtimeMs }))
      .sort((a, b) => b.mtime - a.mtime);
    for (const old of files.slice(keep)) {
      unlinkSync(path.join(dir, old.f));
      console.log("Đã xóa backup cũ:", old.f);
    }
  } catch {
    // ignore
  }
}

async function main() {
  loadEnv();
  const databaseUrl = process.env.DATABASE_URL || "file:./dev.db";
  const backupDir = path.resolve(process.env.BACKUP_DIR || "./storage/backups");
  mkdirSync(backupDir, { recursive: true });
  const keep = Number(process.env.BACKUP_KEEP || 14);

  if (databaseUrl.startsWith("file:")) {
    const raw = databaseUrl.slice("file:".length);
    const dbPath = path.isAbsolute(raw) ? raw : path.resolve("prisma", raw);
    if (!existsSync(dbPath)) {
      console.error("Không tìm thấy file SQLite:", dbPath);
      process.exit(1);
    }
    const fileName = `erpirr-sqlite-${timestamp()}.db`;
    const outPath = path.join(backupDir, fileName);
    copyFileSync(dbPath, outPath);
    console.log(`Đã backup SQLite → ${outPath} (${(statSync(outPath).size / 1024).toFixed(1)} KB)`);
    pruneOldBackups(backupDir, "erpirr-sqlite-", keep);
    await uploadToR2(outPath, fileName);
    console.log(
      "Lưu ý production: dừng ghi hoặc dùng `sqlite3 .backup` để có bản backup nhất quán khi đang có ghi đồng thời."
    );
    return;
  }

  if (databaseUrl.startsWith("postgresql://") || databaseUrl.startsWith("postgres://")) {
    const fileName = `erpirr-postgres-${timestamp()}.dump`;
    const outPath = path.join(backupDir, fileName);
    const result = spawnSync(
      "pg_dump",
      ["--dbname", databaseUrl, "--format=custom", "--no-owner", "--no-privileges", "--file", outPath],
      { stdio: "inherit", env: process.env }
    );
    if (result.error || result.status !== 0) {
      console.error(
        "pg_dump thất bại. Cần cài PostgreSQL client và đảm bảo `pg_dump` có trong PATH." +
          (result.error ? ` (${result.error.message})` : "")
      );
      process.exit(1);
    }
    console.log(`Đã backup PostgreSQL → ${outPath} (${(statSync(outPath).size / 1024).toFixed(1)} KB)`);
    pruneOldBackups(backupDir, "erpirr-postgres-", keep);
    await uploadToR2(outPath, fileName);
    console.log(`Khôi phục: pg_restore --clean --if-exists --dbname "<DATABASE_URL>" "${outPath}"`);
    return;
  }

  console.error("DATABASE_URL không được hỗ trợ:", databaseUrl);
  process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
