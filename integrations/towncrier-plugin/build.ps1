param(
  [ValidateSet("all", "wasm", "lint", "test", "clean")]
  [string]$Target = "all"
)

$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = Resolve-Path (Join-Path $RootDir "..\..")
$BinDir = Join-Path $RepoRoot "build\bin"
$WasmOut = Join-Path $BinDir "towncrier-chatmap.wasm"

Push-Location $RootDir
try {
  function Invoke-Lint {
    Write-Host "==> Checking code modernizations (go fix --diff)..."
    $prevPref = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    $diffOutput = & go fix --diff ./... 2>&1
    $fixExit = $LASTEXITCODE
    $ErrorActionPreference = $prevPref
    if ($fixExit -ne 0 -or ($diffOutput | Out-String).Trim().Length -gt 0) {
      $diffOutput | ForEach-Object { Write-Host $_ }
      throw "Run 'go fix ./...' to apply unfixed modernizations."
    }

    Write-Host "==> Vetting WASM build target..."
    $prevGOOS = $env:GOOS
    $prevGOARCH = $env:GOARCH
    $prevCGO = $env:CGO_ENABLED
    try {
      $env:GOOS = "wasip1"
      $env:GOARCH = "wasm"
      $env:CGO_ENABLED = "0"
      & go vet ./cmd/chatmap-plugin
      if ($LASTEXITCODE -ne 0) { throw "go vet (wasm) failed" }
    } finally {
      $env:GOOS = $prevGOOS
      $env:GOARCH = $prevGOARCH
      $env:CGO_ENABLED = $prevCGO
    }

    Write-Host "==> Running golangci-lint-v2..."
    & golangci-lint-v2 run ./...
    if ($LASTEXITCODE -ne 0) { throw "golangci-lint-v2 failed" }
  }

  function Invoke-Test {
    $cgo = (& go env CGO_ENABLED).Trim()
    $cc = (& go env CC).Trim()
    if ($cgo -eq "1" -and $cc -notmatch "zig") {
      Write-Host "==> Running unit & race tests..."
      & go test -race -count=1 ./...
    } else {
      Write-Host "==> Running unit tests (use ./build.sh test in WSL/Linux/macOS for -race)..."
      & go test -count=1 ./...
    }
    if ($LASTEXITCODE -ne 0) { throw "go test failed" }
  }

  function Build-Wasm {
    Write-Host "==> Building $WasmOut..."
    New-Item -ItemType Directory -Force -Path $BinDir | Out-Null
    $prevGOOS = $env:GOOS
    $prevGOARCH = $env:GOARCH
    $prevCGO = $env:CGO_ENABLED
    try {
      $env:GOOS = "wasip1"
      $env:GOARCH = "wasm"
      $env:CGO_ENABLED = "0"
      & go build -trimpath -buildmode=c-shared -ldflags="-s -w" -o $WasmOut ./cmd/chatmap-plugin
      if ($LASTEXITCODE -ne 0) { throw "go build (wasm) failed" }
    } finally {
      $env:GOOS = $prevGOOS
      $env:GOARCH = $prevGOARCH
      $env:CGO_ENABLED = $prevCGO
    }
    Write-Host "Built $WasmOut"
  }

  switch ($Target) {
    "wasm"  { Build-Wasm }
    "lint"  { Invoke-Lint }
    "test"  { Invoke-Test }
    "all"   { Invoke-Lint; Invoke-Test; Build-Wasm }
    "clean" { Remove-Item -Force -ErrorAction SilentlyContinue $WasmOut }
  }
} finally {
  Pop-Location
}
