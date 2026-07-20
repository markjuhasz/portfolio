# Sync vibe project copies from C:\Marci\_Design\00_ai into portfolio/vibe-projects/
# Does not modify source folders — copy only.

$ErrorActionPreference = "Stop"
$Root = Split-Path $PSScriptRoot -Parent
$SourceRoot = Split-Path $Root -Parent
$DestRoot = Join-Path $Root "vibe-projects"

$ExcludeDirs = @(
  "node_modules", ".git", ".next", "dist", ".output", ".nuxt",
  "__pycache__", ".cursor", "coverage", ".vercel", "out"
)

$Projects = @(
  @{ Source = "visual_essays"; Dest = "visual-essays" },
  @{ Source = "book_club"; Dest = "book-club" },
  @{ Source = "whatsfortonight"; Dest = "whatsfortonight" },
  @{ Source = "ux_research_platform"; Dest = "ux-research-platform" }
)

function Sync-Project {
  param([string]$SourceName, [string]$DestName)

  $src = Join-Path $SourceRoot $SourceName
  $dest = Join-Path $DestRoot $DestName

  if (-not (Test-Path $src)) {
    Write-Warning "Source not found: $src"
    return
  }

  New-Item -ItemType Directory -Force -Path $dest | Out-Null

  $xd = ($ExcludeDirs | ForEach-Object { Join-Path $src $_ } | Where-Object { Test-Path $_ }) -join " "
  # robocopy returns 0-7 for success
  $args = @($src, $dest, "/E", "/NFL", "/NDL", "/NJH", "/NJS", "/nc", "/ns", "/np")
  foreach ($dir in $ExcludeDirs) {
    $args += "/XD"
    $args += $dir
  }
  & robocopy @args | Out-Null
  $code = $LASTEXITCODE
  if ($code -ge 8) {
    throw "robocopy failed for $SourceName (exit $code)"
  }
  Write-Host "Synced $SourceName -> vibe-projects/$DestName"
}

Write-Host "Syncing from $SourceRoot ..."
foreach ($p in $Projects) {
  Sync-Project -SourceName $p.Source -DestName $p.Dest
}
Write-Host "Done."
