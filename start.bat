@echo off
chcp 65001 >nul
setlocal
title ERPIRR - ERP Thi công Tưới tự động
cd /d "%~dp0"

echo ==================================================
echo   ERPIRR - Khoi dong may chu local
echo ==================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [LOI] Khong tim thay Node.js. Vui long cai Node.js 22+ tai https://nodejs.org
  pause
  exit /b 1
)

if not exist ".env" (
  echo [1/4] Tao file .env tu .env.example...
  copy /y ".env.example" ".env" >nul
)

if not exist "node_modules" (
  echo [2/4] Cai dat thu vien ^(npm install^)... lan dau co the mat vai phut.
  call npm.cmd install
  if errorlevel 1 goto :error
) else (
  echo [2/4] Da co node_modules, bo qua cai dat.
)

echo [3/4] Dong bo Prisma Client...
call npx.cmd prisma generate
if errorlevel 1 goto :error

if not exist "prisma\dev.db" (
  echo [4/4] Tao co so du lieu va nap du lieu mau...
  call npx.cmd prisma db push --skip-generate
  if errorlevel 1 goto :error
  call npm.cmd run db:seed
  if errorlevel 1 goto :error
) else (
  echo [4/4] Da co co so du lieu prisma\dev.db.
)

echo.
echo Dang khoi dong server tai http://localhost:3000 ...
echo (Nhan Ctrl+C de dung may chu)
echo.
if /i not "%~1"=="--no-browser" (
  start "" /b cmd /c "timeout /t 5 /nobreak >nul & start http://localhost:3000"
)

call npm.cmd run dev
if errorlevel 1 goto :error
goto :eof

:error
echo.
echo [LOI] Khoi dong that bai. Xem chi tiet thong bao phia tren.
pause
exit /b 1
