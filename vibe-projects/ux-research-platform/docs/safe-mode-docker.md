# Safe/Manual-Only Docker Runbook

This profile runs a privacy-safe version of the platform:

- `SAFE_LOCAL_MODE=true` disables AI-driven processing paths (chat, synthesis/workbench runs).
- only the web app and local Postgres are started.
- worker, Redis, and OpenViking are intentionally not required.

## Two ways to run

| Approach | When to use |
|----------|-------------|
| **Build from source** — `docker-compose.safe.yml` | You have the full repo and the machine can run `docker build` (including `npm ci` during build). |
| **Prebuilt image** — `docker-compose.safe.prebuilt.yml` | Target machines cannot build Node/npm (firewall, policy). You build and push once; others only `docker pull` + `compose up`. |

---

## A) Build from source (current default)

### 1) Env file

The repository includes **`.env.safe`** (safe defaults, no API keys). You normally **do not** need to copy anything.

Postgres for this stack is **created by Compose** (`postgres` service: user `ux`, password `ux`, database `ux_platform`). The `web` service gets `DATABASE_URL` pointing at that container—you are not expected to invent a separate database.

Edit `.env.safe` only if you change compose credentials or add a prebuilt image line (`UX_SAFE_WEB_IMAGE`).

### 2) Start containers

```bash
docker compose -f docker-compose.safe.yml up --build
```

Services:

- `web` on `http://localhost:3000`
- `postgres` on `localhost:5432` (pgvector-enabled image)

The web container runs `prisma migrate deploy` on startup.

---

## B) Prebuilt image (small handoff for other computers)

The recipient does **not** need the monorepo or Node.js. They need Docker, this compose file, `.env.safe`, and access to your pushed image (registry or offline tar).

### B1) Publisher — build and push (once per release)

On a machine that **can** build (CI or your laptop), from repo root:

```bash
# choose a tag, e.g. 1.0.0 — replace YOUR_REGISTRY/YOUR_IMAGE
docker build -f Dockerfile.web -t YOUR_REGISTRY/YOUR_IMAGE:1.0.0 .
docker push YOUR_REGISTRY/YOUR_IMAGE:1.0.0
```

Examples for `YOUR_REGISTRY/YOUR_IMAGE`:

- Docker Hub: `docker.io/youruser/ux-platform-safe-web:1.0.0`
- GitHub Container Registry: `ghcr.io/your-org/ux-platform-safe-web:1.0.0`

### B2) Recipient — run without building

Copy to the other machine (USB is fine):

- `docker-compose.safe.prebuilt.yml`
- `.env.safe` (from the repo, or copy from `.env.safe.example`)

In `.env.safe`, set the image reference:

```env
UX_SAFE_WEB_IMAGE=YOUR_REGISTRY/YOUR_IMAGE:1.0.0
```

Start (use `--env-file .env.safe` so `UX_SAFE_WEB_IMAGE` is available for compose interpolation and for the `web` service):

```bash
docker compose --env-file .env.safe -f docker-compose.safe.prebuilt.yml pull
docker compose --env-file .env.safe -f docker-compose.safe.prebuilt.yml up -d
```

Open `http://localhost:3000`.

### B3) Fully offline handoff (no registry)

On the publisher machine after `docker build`:

```bash
docker save YOUR_REGISTRY/YOUR_IMAGE:1.0.0 -o ux-platform-safe-web-1.0.0.tar
```

Copy `ux-platform-safe-web-1.0.0.tar` to the offline machine, then:

```bash
docker load -i ux-platform-safe-web-1.0.0.tar
```

Use the same tag in `UX_SAFE_WEB_IMAGE` inside `.env.safe` as you used when saving, then:

```bash
docker compose --env-file .env.safe -f docker-compose.safe.prebuilt.yml up -d
```

(no `pull` needed; image is already loaded locally).

## 3) Verify safe mode behavior

- Chat page is visible but sending is disabled.
- Workbench/Pro Workbench actions are hidden or blocked.
- Synthesis run routes return safe-mode disabled behavior.
- Manual flows remain available:
  - Codebook CRUD
  - Manual coding/chunk assignment
  - Coding matrix/reports

## 4) Stop and clean up

```bash
docker compose -f docker-compose.safe.yml down
```

To remove DB data volume too:

```bash
docker compose -f docker-compose.safe.yml down -v
```
