param([Parameter(Mandatory = $true)][string]$Key)

# Thong diep tieng Viet co dau cho cac script chay .bat (bat giu nguyen ASCII de cmd khong bi lech con tro).
$messages = @{
  TITLE         = 'ERPIRR - ERP Thi công Tưới tự động'
  BANNER        = '  ERPIRR - Khởi động máy chủ local'
  ERR_NODE      = '[LỖI] Không tìm thấy Node.js. Vui lòng cài Node.js 22+ tại https://nodejs.org'
  STEP1         = '[1/4] Tạo file .env từ .env.example...'
  STEP2_INSTALL = '[2/4] Cài đặt thư viện (npm install)... lần đầu có thể mất vài phút.'
  STEP2_SKIP    = '[2/4] Đã có node_modules, bỏ qua cài đặt.'
  STEP3         = '[3/4] Đồng bộ Prisma Client...'
  STEP4_INIT    = '[4/4] Tạo cơ sở dữ liệu và nạp dữ liệu mẫu...'
  STEP4_EXISTS  = '[4/4] Đã có cơ sở dữ liệu prisma\dev.db.'
  STARTING      = 'Đang khởi động server tại http://localhost:3000 ...'
  HINT          = '(Nhấn Ctrl+C để dừng máy chủ)'
  ERR_FAIL      = '[LỖI] Khởi động thất bại. Xem chi tiết thông báo phía trên.'
  DEMO_STEP1    = '[1/3] Tạo schema demo.db...'
  DEMO_STEP2    = '[2/3] Seed dữ liệu demo A-Z...'
  DEMO_STARTING = 'Đang khởi động ERPIRR DEMO tại http://localhost:3100 ...'
}

if ($Key -eq 'TITLE') {
  [Console]::Title = $messages[$Key]
  exit 0
}
if (-not $messages.ContainsKey($Key)) {
  Write-Host "[print-vi] Unknown key: $Key"
  exit 1
}
Write-Host $messages[$Key]
