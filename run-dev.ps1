param(
  [switch]$Seed,
  [switch]$Open
)

$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot

try {
  if (-not (Test-Path 'node_modules')) {
    Write-Host '[chatmap] Installing npm dependencies...' -ForegroundColor Cyan
    npm install
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  }

  if (-not (Test-Path '.env') -and (Test-Path '.env.example')) {
    Copy-Item '.env.example' '.env'
  }

  $env:DEV_AUTH = 'true'
  $env:HOST = '127.0.0.1'
  $env:PORT = '8787'
  $env:CHATMAP_DB_PATH = './data/dev.db'
  $env:APP_BASE_URL = 'http://localhost:5173'
  $env:CNAME_TARGET = 'maps.localhost'
  $env:TRUST_PROXY = 'true'

  if ($Seed -or -not (Test-Path 'data\dev.db')) {
    Write-Host '[chatmap] Seeding local database (data\dev.db)...' -ForegroundColor Cyan
    npm run seed
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  }

  Write-Host ''
  Write-Host 'ChatMap Local Dev (DEV_AUTH=true)' -ForegroundColor Green
  Write-Host '  Home & Dev Sign-In:   http://localhost:5173/'
  Write-Host '  Seeded Public Map:    http://localhost:5173/m/cozy_stream'
  Write-Host '  Custom Domain Test:   http://cozy.localhost:5173/'
  Write-Host '  Dashboard:            http://localhost:5173/m/cozy_stream/admin'
  Write-Host '  OBS Overlay:          http://localhost:5173/m/cozy_stream/overlay'
  Write-Host ''

  if ($Open) {
    Start-Job -ScriptBlock {
      Start-Sleep -Seconds 3
      Start-Process 'http://localhost:5173/'
    } | Out-Null
  }

  npm run dev
}
finally {
  Pop-Location
}
