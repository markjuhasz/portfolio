# Builds vibe-project copies into public/demos/ for iframe previews.
$ErrorActionPreference = "Stop"
$Root = Split-Path $PSScriptRoot -Parent
$Demos = Join-Path $Root "public\demos"

function Clear-DemoDir {
  param([string]$Name)
  $path = Join-Path $Demos $Name
  if (Test-Path $path) {
    Remove-Item $path -Recurse -Force
  }
  New-Item -ItemType Directory -Force -Path $path | Out-Null
}

function Copy-Tree {
  param([string]$From, [string]$To)
  New-Item -ItemType Directory -Force -Path $To | Out-Null
  robocopy $From $To /E /NFL /NDL /NJH /NJS /nc /ns /np | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "Copy failed: $From -> $To" }
}

Write-Host "Building visual-essays..."
$ve = Join-Path $Root "vibe-projects\visual-essays"
Push-Location $ve
if (-not (Test-Path "node_modules")) { npm install }
$env:PORTFOLIO_BASE = "/demos/interactive-essays/"
npm run build
Pop-Location
Clear-DemoDir "interactive-essays"
Copy-Tree (Join-Path $ve "dist") (Join-Path $Demos "interactive-essays")

Write-Host "Building book-club..."
$bc = Join-Path $Root "vibe-projects\book-club"
Push-Location $bc
if (-not (Test-Path "node_modules")) { npm install }
$env:PORTFOLIO_DEMO = "1"
$env:DATABASE_URL = ""
npm run generate:portfolio
Pop-Location
Clear-DemoDir "book-club-website"
Copy-Tree (Join-Path $bc ".output\public") (Join-Path $Demos "book-club-website")

Write-Host "Building recipe-app export..."
$wftRoot = Join-Path $Root "vibe-projects\whatsfortonight"
$wft = Join-Path $wftRoot "portfolio-export"
Push-Location $wftRoot
if (-not (Test-Path "node_modules")) { npm install }
Pop-Location
Push-Location $wft
if (-not (Test-Path "node_modules")) { npm install }
npm run build
Pop-Location
Clear-DemoDir "recipe-app"
Copy-Tree (Join-Path $wft "out") (Join-Path $Demos "recipe-app")

Write-Host "Building ux-research export..."
$uxRoot = Join-Path $Root "vibe-projects\ux-research-platform"
$ux = Join-Path $uxRoot "apps\web\portfolio-export"
if (-not (Test-Path (Join-Path $uxRoot "node_modules"))) {
  Push-Location $uxRoot
  npm install --ignore-scripts 2>$null
  if ($LASTEXITCODE -ne 0) { npm install }
  Pop-Location
}
Write-Host "  Building monorepo packages..."
$prevEap = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
foreach ($pkg in @("transcript-parse", "csv-tabular", "ai", "synthesis-workflow")) {
  Push-Location (Join-Path $uxRoot "packages\$pkg")
  npm run build 2>&1 | Out-Null
  Pop-Location
}
$ErrorActionPreference = $prevEap
Push-Location $ux
if (-not (Test-Path "node_modules")) { npm install }
npm run build
Pop-Location
Clear-DemoDir "ux-research-repository"
Copy-Tree (Join-Path $ux "out") (Join-Path $Demos "ux-research-repository")

# Remove obsolete placeholder demos only
foreach ($old in @("sample", "_shared")) {
  $p = Join-Path $Demos $old
  if (Test-Path $p) { Remove-Item $p -Recurse -Force }
}

Write-Host "Done - demos in public/demos/"
