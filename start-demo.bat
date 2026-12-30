@echo off
REM Chạy ERPIRR trên CSDL DEMO đầy đủ 30 dự án (prisma/demo.db), không đụng prisma/dev.db thật
set DATABASE_URL=file:./demo.db
if not exist "%~dp0prisma\demo.db" (
  echo [1/2] Tao schema demo.db...
  call npx prisma db push --skip-generate
  echo [2/2] Seed du lieu demo A-Z...
  call npm run db:seed:full
)
echo Dang khoi dong ERPIRR DEMO tai http://localhost:3100 ...
call npx next start -p 3100
