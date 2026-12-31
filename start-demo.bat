@echo off
chcp 65001 >nul
REM Chay ERPIRR tren CSDL DEMO day du 30 du an (prisma/demo.db), khong dung prisma/dev.db that
cd /d "%~dp0"
set DATABASE_URL=file:./demo.db
if not exist "prisma\demo.db" (
  call :vi DEMO_STEP1
  call npx prisma db push --skip-generate
  if errorlevel 1 exit /b 1
  call :vi DEMO_STEP2
  call npm run db:seed:full
  if errorlevel 1 exit /b 1
)
if not exist ".next\BUILD_ID" (
  echo [3/3] Build production...
  call npm run build
  if errorlevel 1 exit /b 1
)
call :vi DEMO_STARTING
call npx next start -p 3100
exit /b

:vi
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\print-vi.ps1" %1
exit /b
