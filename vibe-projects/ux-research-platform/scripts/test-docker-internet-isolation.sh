#!/usr/bin/env bash
# Verify that the local Docker stack:
#   1. CANNOT reach the public internet (with the offline overlay applied), and
#   2. CAN still resolve / reach internal peers (postgres, redis, openviking)
#      and host.docker.internal (Ollama on the Docker host).
#
# Usage:
#   docker compose -f docker-compose.local.yml -f docker-compose.local.offline.yml up -d
#   bash scripts/test-docker-internet-isolation.sh
#
# Probes match the smallest tool already present in each image:
#   node images   -> node -e "..."
#   python images -> python3 -c "..."
#   debian-slim   -> getent ahosts (DNS-only smoke check)

set -u

if command -v tput >/dev/null 2>&1 && [ -t 1 ]; then
  GREEN=$(tput setaf 2); RED=$(tput setaf 1); GRAY=$(tput setaf 8 2>/dev/null || tput setaf 7); CYAN=$(tput setaf 6); RESET=$(tput sgr0)
else
  GREEN=""; RED=""; GRAY=""; CYAN=""; RESET=""
fi

ok()   { printf "  %s[OK]%s    %s\n"  "$GREEN" "$RESET" "$1"; }
bad()  { printf "  %s[FAIL]%s  %s\n"  "$RED"   "$RESET" "$1"; }
skip() { printf "  %s[SKIP]%s  %s\n"  "$GRAY"  "$RESET" "$1"; }
info() { printf "%s%s%s\n"            "$CYAN"  "$1"     "$RESET"; }

declare -a CONTAINERS_NODE=("ux_platform_local_web" "ux_platform_local_worker")
declare -a CONTAINERS_PY=("ux_platform_local_openviking")
declare -a CONTAINERS_SH=("ux_platform_local_postgres" "ux_platform_local_redis")

is_running() {
  local name="$1"
  local state
  state=$(docker inspect -f '{{.State.Running}}' "$name" 2>/dev/null) || return 1
  [ "$state" = "true" ]
}

NODE_PROBE='fetch("https://1.1.1.1/cdn-cgi/trace", {signal: AbortSignal.timeout(3000)}).then(r => { console.log("REACHABLE:" + r.status); process.exit(0); }).catch(e => { console.log("BLOCKED:" + (e && e.message ? e.message : e)); process.exit(1); });'

PY_PROBE='import socket, sys, urllib.request
socket.setdefaulttimeout(3)
try:
    r = urllib.request.urlopen("https://1.1.1.1/cdn-cgi/trace", timeout=3)
    print("REACHABLE:" + str(r.status)); sys.exit(0)
except Exception as e:
    print("BLOCKED:" + type(e).__name__ + ":" + str(e)); sys.exit(1)'

EXTERNAL_FAILS=0
INTERNAL_FAILS=0
HOST_FAILS=0

probe_external() {
  local name="$1" type="$2" output exit_code
  case "$type" in
    node)   output=$(docker exec "$name" node -e "$NODE_PROBE" 2>&1)    ; exit_code=$? ;;
    python) output=$(docker exec "$name" python3 -c "$PY_PROBE" 2>&1)   ; exit_code=$? ;;
    shell)  output=$(docker exec "$name" getent ahosts example.com 2>&1); exit_code=$? ;;
  esac
  output=$(echo "$output" | tr '\n' ' ' | tr -s ' ')
  if [ "$exit_code" -ne 0 ]; then
    ok "$name: blocked  ($output)"
  else
    bad "$name: REACHABLE — egress is NOT isolated. Output: $output"
    EXTERNAL_FAILS=$((EXTERNAL_FAILS+1))
  fi
}

probe_internal_dns() {
  local from="$1" to="$2" output
  output=$(docker exec "$from" getent hosts "$to" 2>&1)
  local rc=$?
  output=$(echo "$output" | tr '\n' ' ' | tr -s ' ')
  if [ "$rc" -eq 0 ] && [ -n "$output" ]; then
    ok "$from -> $to: $output"
  else
    bad "$from -> $to: unreachable. $output"
    return 1
  fi
}

info ""
info "== External egress (expected: BLOCKED for offline overlay) =="
for c in "${CONTAINERS_NODE[@]}"; do is_running "$c" && probe_external "$c" node   || skip "$c not running"; done
for c in "${CONTAINERS_PY[@]}";   do is_running "$c" && probe_external "$c" python || skip "$c not running"; done
for c in "${CONTAINERS_SH[@]}";   do is_running "$c" && probe_external "$c" shell  || skip "$c not running"; done

info ""
info "== Internal service-to-service DNS (expected: OK) =="
PAIRS=(
  "ux_platform_local_web:postgres"
  "ux_platform_local_web:redis"
  "ux_platform_local_web:openviking"
  "ux_platform_local_worker:postgres"
  "ux_platform_local_worker:redis"
  "ux_platform_local_worker:openviking"
)
for pair in "${PAIRS[@]}"; do
  from="${pair%%:*}"; to="${pair##*:}"
  if is_running "$from"; then
    probe_internal_dns "$from" "$to" || INTERNAL_FAILS=$((INTERNAL_FAILS+1))
  else
    skip "$from -> $to: source container not running"
  fi
done

info ""
info "== Host gateway (Ollama on the Docker host) =="
for c in ux_platform_local_web ux_platform_local_worker ux_platform_local_openviking; do
  if is_running "$c"; then
    probe_internal_dns "$c" host.docker.internal || HOST_FAILS=$((HOST_FAILS+1))
  else
    skip "$c not running"
  fi
done

info ""
info "Summary:"
info "  external reach (want 0): $EXTERNAL_FAILS"
info "  internal DNS  (want 0):  $INTERNAL_FAILS"
info "  host gateway  (want 0):  $HOST_FAILS"

if [ "$EXTERNAL_FAILS" -eq 0 ] && [ "$INTERNAL_FAILS" -eq 0 ] && [ "$HOST_FAILS" -eq 0 ]; then
  printf "%sPASS — stack is isolated from the public internet, internals OK.%s\n" "$GREEN" "$RESET"
  exit 0
else
  printf "%sSome checks failed. See output above.%s\n" "$RED" "$RESET"
  exit 1
fi
