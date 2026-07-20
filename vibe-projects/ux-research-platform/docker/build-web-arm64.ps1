# Build web image for linux/arm64 → arturdent77/ux_research:web-arm64
# Run from repo root:  pwsh -File docker/build-web-arm64.ps1
# Push:  $env:PUSH = "1"; pwsh -File docker/build-web-arm64.ps1

param(
    [string]$Tag = "arturdent77/ux_research:web-arm64",
    [string]$Dockerfile = "Dockerfile.web"
)

$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
Set-Location $root

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    throw "docker not found"
}

$push = $env:PUSH -eq "1"
$args = @(
    "buildx", "build",
    "--platform", "linux/arm64",
    "-f", $Dockerfile,
    "-t", $Tag,
    "--provenance=false",
    "--sbom=false",
    "."
)
if ($push) {
    Write-Host "Building and pushing $Tag ..."
    docker @args --push
} else {
    Write-Host "Building $Tag (--load) ..."
    docker @args --load
}
Write-Host "Done. Tag: $Tag"
