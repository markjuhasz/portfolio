#!/usr/bin/env sh
# Build the Next.js web image for linux/arm64 and tag for Docker Hub.
# Matches registry naming used elsewhere: arturdent77/ux_research (see docker-compose.local.openviking.yml).
#
# Usage (from repo root):
#   ./docker/build-web-arm64.sh              # build + load into local Docker (single-platform)
#   PUSH=1 ./docker/build-web-arm64.sh       # build and push (no --load; requires docker login)
#
# On Apple Silicon (arm64 host), --load works quickly. On amd64, QEMU emulation is slower but works.

set -eu

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

TAG="${TAG:-arturdent77/ux_research:web-arm64}"
DOCKERFILE="${DOCKERFILE:-Dockerfile.web}"

if ! docker buildx version >/dev/null 2>&1; then
  echo "docker buildx is required (Docker Desktop or buildx plugin)." >&2
  exit 1
fi

# Ensure a builder that can emit arm64 (desktop default usually can).
docker buildx inspect >/dev/null 2>&1 || docker buildx create --name multiarch --use 2>/dev/null || true

if [ "${PUSH:-0}" = "1" ]; then
  echo "Building and pushing ${TAG} (linux/arm64)..."
  docker buildx build \
    --platform linux/arm64 \
    -f "$DOCKERFILE" \
    -t "$TAG" \
    --provenance=false \
    --sbom=false \
    --push \
    .
  echo "Pushed ${TAG}"
else
  echo "Building ${TAG} (linux/arm64) with --load..."
  docker buildx build \
    --platform linux/arm64 \
    -f "$DOCKERFILE" \
    -t "$TAG" \
    --provenance=false \
    --sbom=false \
    --load \
    .
  echo "Loaded ${TAG} into local Docker. To publish: PUSH=1 $0"
fi
