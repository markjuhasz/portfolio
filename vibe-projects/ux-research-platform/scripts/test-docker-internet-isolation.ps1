#!/usr/bin/env pwsh
# Verify that the local Docker stack:
#   1. CANNOT reach the public internet (with the offline overlay applied), and
#   2. CAN still resolve / reach internal peers (postgres, redis, openviking)
#      and host.docker.internal (Ollama on the Docker host).
#
# Usage:
#   docker compose -f docker-compose.local.yml -f docker-compose.local.offline.yml up -d
#   pwsh ./scripts/test-docker-internet-isolation.ps1
#
# The script picks the smallest tool already present in each image:
#   node images   -> `node -e "..."` (Node 22 has built-in fetch + AbortSignal.timeout)
#   python images -> `python3 -c "..."`
#   debian-slim   -> `getent ahosts` (DNS-only - fast, requires no extra tools)
# DNS resolution of public domains typically fails on `internal: true` networks
# because Docker's embedded DNS proxies external lookups via the (now-missing)
# NAT path; this is enough signal for a smoke test.

[CmdletBinding()]
param()

$ErrorActionPreference = 'Continue'

function Write-OK   ($msg) { Write-Host "  [OK]    $msg" -ForegroundColor Green }
function Write-Bad  ($msg) { Write-Host "  [FAIL]  $msg" -ForegroundColor Red }
function Write-Skip ($msg) { Write-Host "  [SKIP]  $msg" -ForegroundColor DarkGray }
function Write-Info ($msg) { Write-Host $msg -ForegroundColor Cyan }

$Containers = @(
  [pscustomobject]@{ Name = 'ux_platform_local_web';        Type = 'node'   },
  [pscustomobject]@{ Name = 'ux_platform_local_worker';     Type = 'node'   },
  [pscustomobject]@{ Name = 'ux_platform_local_openviking'; Type = 'python' },
  [pscustomobject]@{ Name = 'ux_platform_local_postgres';   Type = 'shell'  },
  [pscustomobject]@{ Name = 'ux_platform_local_redis';      Type = 'shell'  }
)

function Test-ContainerRunning {
  param([string]$Name)
  $running = (docker inspect -f '{{.State.Running}}' $Name 2>$null) | Select-Object -First 1
  return ($LASTEXITCODE -eq 0 -and $running -eq 'true')
}

# Single-line Node script. We use template literals (backticks) in place of
# double-quoted JS strings because Windows native-command argument parsing
# silently strips inner double quotes when PowerShell hands the string off to
# `docker exec`. Backticks survive intact and behave the same here.
$NodeProbe = 'fetch(`https://1.1.1.1/cdn-cgi/trace`, {signal: AbortSignal.timeout(3000)}).then(r => { console.log(`REACHABLE:${r.status}`); process.exit(0); }).catch(e => { console.log(`BLOCKED:${e && e.message ? e.message : e}`); process.exit(1); });'

# Multi-line Python script; `python3 -c` accepts a single multi-line argument.
$PythonProbe = @"
import socket, sys, urllib.request
socket.setdefaulttimeout(3)
try:
    r = urllib.request.urlopen('https://1.1.1.1/cdn-cgi/trace', timeout=3)
    print('REACHABLE:' + str(r.status)); sys.exit(0)
except Exception as e:
    print('BLOCKED:' + type(e).__name__ + ':' + str(e)); sys.exit(1)
"@

function Invoke-ExternalProbe {
  param([string]$Container, [string]$Type)
  switch ($Type) {
    'node'   { return (& docker exec $Container node -e $NodeProbe 2>&1) }
    'python' { return (& docker exec $Container python3 -c $PythonProbe 2>&1) }
    'shell'  { return (& docker exec $Container getent ahosts example.com 2>&1) }
  }
}

function Invoke-InternalDns {
  param([string]$Container, [string]$Peer)
  return (& docker exec $Container getent hosts $Peer 2>&1)
}

# ----- run -----
Write-Info ''
Write-Info '== External egress (expected: BLOCKED for offline overlay) =='
$externalFailures = 0
foreach ($c in $Containers) {
  if (-not (Test-ContainerRunning -Name $c.Name)) {
    Write-Skip ("{0} not running" -f $c.Name)
    continue
  }
  $output = Invoke-ExternalProbe -Container $c.Name -Type $c.Type
  $exit = $LASTEXITCODE
  $oneLine = ($output -join ' ').Trim() -replace '\s+', ' '
  if ($exit -ne 0) {
    Write-OK ("{0}: blocked  ({1})" -f $c.Name, $oneLine)
  } else {
    Write-Bad ("{0}: REACHABLE - egress is NOT isolated. Output: {1}" -f $c.Name, $oneLine)
    $externalFailures++
  }
}

Write-Info ''
Write-Info '== Internal service-to-service DNS (expected: OK) =='
$internalPairs = @(
  @{ From = 'ux_platform_local_web';    To = 'postgres'   },
  @{ From = 'ux_platform_local_web';    To = 'redis'      },
  @{ From = 'ux_platform_local_web';    To = 'openviking' },
  @{ From = 'ux_platform_local_worker'; To = 'postgres'   },
  @{ From = 'ux_platform_local_worker'; To = 'redis'      },
  @{ From = 'ux_platform_local_worker'; To = 'openviking' }
)
$internalFailures = 0
foreach ($pair in $internalPairs) {
  if (-not (Test-ContainerRunning -Name $pair.From)) {
    Write-Skip ("{0} -> {1}: source container not running" -f $pair.From, $pair.To)
    continue
  }
  $output = Invoke-InternalDns -Container $pair.From -Peer $pair.To
  $oneLine = ($output -join ' ').Trim() -replace '\s+', ' '
  if ($LASTEXITCODE -eq 0 -and $oneLine) {
    Write-OK ("{0} -> {1}: {2}" -f $pair.From, $pair.To, $oneLine)
  } else {
    Write-Bad ("{0} -> {1}: unreachable. {2}" -f $pair.From, $pair.To, $oneLine)
    $internalFailures++
  }
}

Write-Info ''
Write-Info '== Host gateway (Ollama on the Docker host) =='
$hostFailures = 0
foreach ($c in @('ux_platform_local_web', 'ux_platform_local_worker', 'ux_platform_local_openviking')) {
  if (-not (Test-ContainerRunning -Name $c)) { Write-Skip "$c not running"; continue }
  $output = Invoke-InternalDns -Container $c -Peer 'host.docker.internal'
  $oneLine = ($output -join ' ').Trim() -replace '\s+', ' '
  if ($LASTEXITCODE -eq 0 -and $oneLine) {
    Write-OK ("{0} -> host.docker.internal: {1}" -f $c, $oneLine)
  } else {
    Write-Bad ("{0} -> host.docker.internal: not resolved. {1}" -f $c, $oneLine)
    $hostFailures++
  }
}

Write-Info ''
$summary = @"
Summary:
  external reach (want 0): $externalFailures
  internal DNS  (want 0):  $internalFailures
  host gateway  (want 0):  $hostFailures
"@
Write-Info $summary

if ($externalFailures -eq 0 -and $internalFailures -eq 0 -and $hostFailures -eq 0) {
  Write-Host 'PASS - stack is isolated from the public internet, internals OK.' -ForegroundColor Green
  exit 0
} else {
  Write-Host 'Some checks failed. See output above.' -ForegroundColor Yellow
  exit 1
}
