# Re-download Claude placeholder Lotties into public/lottie/
$base = "https://cdn.sanity.io/files/4zrzovbb/claude-com"
$files = @{
  "tier-1" = "62d79f01099dff27d4a29bec00d5ab4ad41f0e3e"
  "tier-2" = "a2c18afc64496a96da5330ea0966ee7259683512"
  "tier-3" = "c9033c6c58bf74aadc2bfa1c6dca7b221f78f0db"
  "intro" = "21ec753cb30a8f9d428903f23e402ed131a9e25e"
  "terminal" = "9611ad6aeacba0804110e28795f5e8a7208766ae"
  "timeline" = "37f89a0357c2d15b69e554a0427652d250404b19"
  "mailbox" = "381c35dbb5df9c4a18273f9f30e81b5c2dd6d218"
}

$outDir = Join-Path $PSScriptRoot "..\public\lottie"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

foreach ($name in $files.Keys) {
  $url = "$base/$($files[$name]).json"
  $dest = Join-Path $outDir "$name.json"
  Write-Host "Fetching $name..."
  Invoke-WebRequest -Uri $url -OutFile $dest -UseBasicParsing
}

Write-Host "Done."
