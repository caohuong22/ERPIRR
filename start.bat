@echo off
chcp 65001 >nul
setlocal
call :vi TITLE
cd /d "%~dp0"

echo ==================================================
call :vi BANNER
echo ==================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  call :vi ERR_NODE
  pause
  exit /b 1
)

if not exist ".env" (
  call :vi STEP1
  copy /y ".env.example" ".env" >nul
)

if not exist "node_modules" (
  call :vi STEP2_INSTALL
  call npm.cmd install
  if errorlevel 1 goto :error
) else (
  call :vi STEP2_SKIP
)

call :vi STEP3
call npx.cmd prisma generate
if errorlevel 1 goto :error

if not exist "prisma\dev.db" (
  call :vi STEP4_INIT
  call npx.cmd prisma db push --skip-generate
  if errorlevel 1 goto :error
  call npm.cmd run db:seed
  if errorlevel 1 goto :error
) else (
  call :vi STEP4_EXISTS
)

echo.
call :vi STARTING
call :vi HINT
echo.
if /i not "%~1"=="--no-browser" (
  start "" /b cmd /c "timeout /t 5 /nobreak >nul & start http://localhost:3000"
)

call npm.cmd run dev
if errorlevel 1 goto :error
goto :eof

:vi
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\print-vi.ps1" %1
exit /b

:error
echo.
call :vi ERR_FAIL
pause
exit /b 1
