# Docker image security (CVE hardening)

This repo patches Debian packages (`apt-get upgrade`) and Python transitive deps in [`Dockerfile.openviking`](../Dockerfile.openviking) so vulnerability scanners report fewer Critical/High findings.

OpenViking uses **`python:3.11-slim-bookworm`** (Debian 12, aligned with the Node `bookworm-slim` images) instead of the floating `python:3.11-slim` tag (which tracks the latest Debian slim release).

## Image tags (Compose)

| Service    | Image tag                  |
|-----------|----------------------------|
| Postgres  | `ux-platform/postgres:local` |
| Web       | `ux-platform/web:local`      |
| Worker    | `ux-platform/worker:local`   |
| OpenViking | `ux-platform/openviking:local` |

Build with refreshed base layers:

```bash
docker compose -f docker-compose.local.yml -f docker-compose.local.openviking.yml build --pull
```

## Baseline (upstream bases)

Before building app images, you can compare against upstream bases only:

```bash
docker pull python:3.11-slim node:20-bookworm-slim pgvector/pgvector:pg16
docker scout cves python:3.11-slim
docker scout cves node:20-bookworm-slim
docker scout cves pgvector/pgvector:pg16
```

## Verify after build

```bash
docker scout cves ux-platform/postgres:local
docker scout cves ux-platform/web:local
docker scout cves ux-platform/worker:local
docker scout cves ux-platform/openviking:local
```

Re-scan after dependency changes; remaining findings may require newer upstream OpenViking releases or further base-image bumps.

### What we addressed vs residual noise

**Addressed in our Dockerfiles (typical PyPI CVE lists):**

- `pip`, `setuptools`, `wheel` upgraded before installing OpenViking.
- `aiohttp` and `python-dotenv` upgraded after OpenViking (override transitive pins).
- Deprecated `py` uninstalled (was pulled in via `retry` → OpenViking dependency chain).
- Debian packages refreshed via `apt-get upgrade` on all built images.

**`pip` may warn** that `litellm` (OpenViking dependency) pins `aiohttp==3.13.3` and `python-dotenv==1.0.1`. We intentionally install newer patch versions for security; monitor OpenViking/LiteLLM releases if you see runtime issues.

**Residual scanner findings (not fully fixable inside this repo alone):**

- **`glibc` (e.g. CVE-2026-5435):** Docker Scout often reports “fixed version: not fixed” for broad glibc matches until Debian publishes an updated package. Rebuild periodically with `--pull` and watch `docker scout recommendations <image>`.
- **`postgres:local` / `pgvector/pgvector`:** Upstream Postgres/auxiliary binaries may bundle **Go stdlib**; CVEs there require a newer **upstream `pgvector/pgvector` image** (or PostgreSQL minor bump), not only `apt-get upgrade` in our layer.

## Local network exposure

Compose publishes Postgres, Redis, web, and OpenViking on **127.0.0.1** only so services are not reachable from other machines on the LAN by default. To expose a port broadly, change the `ports:` mapping in the relevant `docker-compose*.yml` file.
