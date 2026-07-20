# UX Research Platform

Monorepo: **Next.js web app**, **BullMQ worker** (interview analysis + synthesis), **PostgreSQL** (Prisma), **Redis** (job queue), optional **OpenViking** (tiered context + semantic `find`).

---

## Local-first stack (`.env.docker` + Docker Compose)

Use this when everything should stay **local** (Docker Postgres/Redis, **Ollama on the host**) with the **full app** (no `SAFE_LOCAL_MODE` — chat, synthesis, and worker jobs run normally).

| File | Role |
|------|------|
| [`.env.docker.example`](.env.docker.example) | Committed template; **`docker-compose.local.yml`** loads it. |
| `.env.docker` (gitignored) | Your copy for **`npm run dev:docker`** / **`npm run worker:docker`** on the host; set `OPENVIKING_WORKSPACE` to an **absolute** path. Copy from the example: `cp .env.docker.example .env.docker` (Windows: copy manually). |
| [`docker-compose.local.build.yml`](docker-compose.local.build.yml) | Adds `build:` for web/worker (and matches their **`:local`** tags). Use when you need to **`docker compose … build`** from the repo Dockerfiles. |
| [`docker-compose.local.nobuild.yml`](docker-compose.local.nobuild.yml) | Pins **`:local`** tags and drops OpenViking’s `build` block. Use when those images are **already on your machine** — no build step. |

**Full stack in Docker** (web + worker + Postgres + Redis; Ollama still on host at port 11434).

If **`ux-platform/web:local`**, **`ux-platform/worker:local`**, and **`ux-platform/openviking:local`** already exist (from an earlier build or load):

```bash
docker compose -f docker-compose.local.yml -f docker-compose.local.nobuild.yml up -d
```

To build images from source (first time or after Dockerfile / app changes), use the build overlay instead of **`nobuild`**:

```bash
docker compose -f docker-compose.local.yml -f docker-compose.local.build.yml up -d --build
```

Then open [http://localhost:3000](http://localhost:3000). Compose sets `DATABASE_URL` / `REDIS_*` / `LM_SERVER_BASE_URL` for containers and adds `host.docker.internal` for Ollama. **`OPENVIKING_ENABLED` is set to `false` inside web/worker containers** by default (path-based ingest to OV on the host is unreliable); run OpenViking on the host and use **`npm run dev:docker`** + **`npm run worker:docker`** if you need OV from the worker, or add OV + shared staging per [`docker-compose.openviking.example.yml`](docker-compose.openviking.example.yml).

**Host Next.js + Docker data only:** start only DB + Redis — `docker compose -f docker-compose.local.yml up -d postgres redis` — then `npm run prisma:migrate`, **`npm run dev:docker`**, and in another terminal **`npm run worker:docker`** (runs a full worker build, then starts the worker).

Do not run **`docker-compose.safe.yml`** at the same time if it uses the same published ports (`3000`, `5432`, `6379`).

Published ports are bound to **`127.0.0.1`** by default (see compose files). For image rebuilds, CVE scanning, and residual upstream findings, see [`docs/docker-image-security.md`](docs/docker-image-security.md).

### Offline / no-internet overlay (optional)

Layer **`docker-compose.local.offline.yml`** on top of `docker-compose.local.yml` to cut public-internet egress for every application container while preserving service-to-service communication, browser access to the web app, and **Ollama on the host**:

```bash
docker compose \
  -f docker-compose.local.yml \
  -f docker-compose.local.build.yml \
  -f docker-compose.local.offline.yml \
  up -d --build
```

If you already have the **`:local`** images and want **no build**, swap the middle file for **`docker-compose.local.nobuild.yml`** and omit **`--build`**.

> The **`build`** overlay overrides the digest-pinned `ux-platform/web@sha256:…` / `ux-platform/worker@sha256:…` references with **`:local`** and a `build:` context. Without either **`build`** or **`nobuild`**, fresh `up` runs that lack those exact digests fail with `pull access denied for ux-platform/web`. Use **`nobuild`** when the three **`:local`** tags are already present; use **`build`** with **`--build`** when you need to rebuild from the Dockerfiles.

How the offline overlay works
:    To get reliable isolation on Docker Desktop without breaking host-gateway access (`host.docker.internal`), the application containers (web, worker, openviking, postgres, redis) all sit on a **`internal: true`** bridge — the only Docker primitive that fully cuts public egress. Two tiny proxy containers straddle that internal network and a regular bridge:
:    - **`ingress-web`** (`alpine/socat`) — accepts inbound TCP from the host on `127.0.0.1:3000` and forwards to `web:3000`.
:    - **`ollama-proxy`** (`nginx:alpine`, config in [`docker/ollama-proxy/nginx.conf`](docker/ollama-proxy/nginx.conf)) — HTTP reverse-proxy that listens on the internal network at `ollama-proxy:11434` and forwards to `host.docker.internal:11434`, **rewriting `Host: localhost`** so Ollama's default CSRF allowlist accepts the request without any host-side `OLLAMA_ORIGINS` change. The overlay rewires `LM_SERVER_BASE_URL` for `web` and `worker` to point at the proxy.
:    Neither proxy initiates outbound traffic on its own. The application containers therefore have no route to the public internet — only to each other, to the proxies, and through the proxies to the host's Ollama. Ollama on the host stays in its default secure configuration (loopback-only, browser-CSRF-protected).

Heads-up
:    - **`.env` is excluded from images.** A `.dockerignore` rule keeps your repo-root `.env` out of `ux-platform/web|worker:local`. Compose feeds the runtime its env via `env_file: .env.docker` plus the `environment:` block. **Rebuild your `:local` images** (`up -d --build`) once after pulling this change so older images don't carry your old `.env` (with cloud DB URLs, Groq/Google keys) into the offline stack.
:    - Cloud LLM providers (Groq, OpenAI, Google AI) become unreachable from the containers. Use Ollama on the host for chat / synthesis when this overlay is active. Empty `GROQ_API_KEY` / `GOOGLE_API_KEY` in `.env.docker` is the right default.
:    - `postgres` (5432), `redis` (6379), and `openviking` (1933) lose their `127.0.0.1` host publishings under this overlay because they sit on the internal network. Use `docker exec` (psql, redis-cli, curl) for direct CLI access, or extend the overlay with a per-service socat sibling.

Verify it's working
:    - **In the app:** open <http://localhost:3000> and click **"Test internet access"** at the bottom of the home page (requires a rebuilt `web:local` image — see the build overlay note above).
:    - **From a shell** (Windows PowerShell):

         ```powershell
         powershell -File scripts\test-docker-internet-isolation.ps1
         ```

         or bash / WSL:

         ```bash
         bash scripts/test-docker-internet-isolation.sh
         ```

         Both scripts probe public endpoints from inside each container (expected: blocked) and confirm internal DNS still resolves (expected: OK). To restore internet access just drop the `-f docker-compose.local.offline.yml` overlay and recreate the stack.

---

## Quick start

| `python openviking/run_server.py --host 127.0.0.1 --port 1933 --config openviking/ov.conf` | OpenViking wrapper |
| `npm run dev` | Web app with root `.env` |
| `npm run worker` | Run worker with root `.env` (runs `npm run build:worker` first) |

## Quick start

**What to run (and in what order):** use **one terminal per long-running process**. All `npm` commands below assume the **repository root** as the current directory.

### 0) One-time prerequisites

- **Node.js** ≥ 20  
- **PostgreSQL** reachable (e.g. Neon) — set `DATABASE_URL` in a root **`.env`** file (see **[`.env.example`](.env.example)** for a full template including **local vs Groq** via `LLM_CHAT_PROVIDER`)  
- **Redis** reachable — set `REDIS_HOST`, `REDIS_PORT`, and `REDIS_PASSWORD` if needed (see [`docs/SETUP.md`](docs/SETUP.md))  
- **Local or Groq LLM** — set **`LLM_CHAT_PROVIDER`** (`local` default vs `groq`) and matching **`LM_SERVER_*`** or **`GROQ_API_KEY`** / **`LLM_MODEL`** (see [`.env.example`](.env.example) and [`docs/SETUP.md`](docs/SETUP.md))  
- **Embeddings for pgvector RAG** — **Ollama-compatible** local `/v1/embeddings` (`LM_SERVER_*`); see [`docs/SETUP.md`](docs/SETUP.md).

Install dependencies (run from repo root; install app packages if your setup requires it):

```bash
npm install
cd apps/web && npm install && cd ../..
cd apps/worker && npm install && cd ../..
```

Generate Prisma client (and run migrations when the schema changes):

```bash
npm run prisma:generate
npm run prisma:migrate
```

### 1) Web app (Next.js) — **required**

Loads the root **`.env`** via `env-cmd` (so `DATABASE_URL`, `REDIS_*`, `LM_SERVER_*`, `OPENVIKING_*` are available):

```bash
npm run dev
```

- Default URL: **http://localhost:3000**  
- **Do not** rely on `cd apps/web && next dev` alone unless you copy env into `apps/web/.env` — see [`docs/SETUP.md`](docs/SETUP.md).

### 2) Worker — **required** for background jobs

Interview analysis, synthesis, and embedding jobs are processed here (Redis + local LLM + DB):

```bash
npm run worker
```

Each run executes **`npm run build:worker`** first (transcript-parse, csv-tabular, `@ux-platform/ai`, synthesis-workflow, then the worker `tsc`), then starts **`apps/worker/dist/index.js`** with root `.env` via `env-cmd`.

**Windows `EPERM` on `prisma generate`:** Commands that run **`prisma generate`** (for example **`npm run dev`**, **`postinstall`**, or **`npm run prisma:generate`**) replace `node_modules/.prisma/client/query_engine-windows.dll.node`. If **any Node process** still has it loaded (this worker, Next.js, another terminal), the rename fails. **Stop** other Node processes using Prisma, then retry. After **schema** changes, run **`npm run prisma:generate`** (and migrate) before relying on a rebuilt worker.

The worker **also loads the repo root `.env`** (via `dotenv`), so `EMBEDDING_PROVIDER` and other embedding vars apply even if you don’t use `env-cmd` for that process.

### 3) OpenViking (optional)

Only needed if **`OPENVIKING_ENABLED=true`** in `.env`. Used for extra context / `find` during synthesis and optional highlight narrowing (see [`docs/openviking.md`](docs/openviking.md)).

1. **Python 3.10+** and:

   ```bash
   pip install openviking
   ```

2. **Config** — create **`openviking/ov.conf`** (gitignored). Start from [`openviking/ov.conf.example`](openviking/ov.conf.example) and set (local-first: point both app RAG and OpenViking at the same **768-dim** Ollama embeddings):

   - `storage.workspace` → e.g. `openviking\.workspace` under this repo (already ignored in `.gitignore`)
   - `embedding.dense` → must match **`.env` `EMBEDDING_PROVIDER`** and dimension **768** (e.g. Ollama `http://127.0.0.1:11434/v1` with a 768-dim model).
   - `vlm` → a chat-capable OpenAI-compatible API (typically same base as `LM_SERVER_BASE_URL`)

   Save as **UTF-8 without BOM** (PowerShell’s default UTF-8 can add a BOM and break OpenViking’s JSON parser).

3. **Start the server** (Windows: if `openviking-server` is not on `PATH`, use the module form):

   ```bash
   python -m openviking_cli.server_bootstrap --host 127.0.0.1 --port 1933 --config openviking/ov.conf
   ```

4. In **`.env`** (repo root):

   ```env
   OPENVIKING_ENABLED=true
   OPENVIKING_URL=http://127.0.0.1:1933
   ```

5. Smoke test:

   ```bash
   curl http://127.0.0.1:1933/health
   ```

### 4) Redis — **required** for queuing

Not a command from this repo: use your **cloud Redis** (per `.env`) or run Redis locally / Docker — see [`docs/SETUP.md`](docs/SETUP.md).

### Safe/manual-only Docker profile (alternative; no worker)

Use this when you need a privacy-safe deployment on locked-down work machines:

- AI/OpenViking/workbench runs disabled with `SAFE_LOCAL_MODE=true`
- only web + local pgvector Postgres run
- no worker/Redis process required for manual coding/report flows

```bash
docker compose -f docker-compose.safe.yml up --build
```

The repo includes [`.env.safe`](.env.safe) with safe defaults (no secrets). To customize, edit that file or copy from [`.env.safe.example`](.env.safe.example).

Then open [http://localhost:3000](http://localhost:3000).

**Prebuilt image (no build on the target machine):** build and push the web image from repo root (`docker build -f Dockerfile.web -t <registry>/<name>:<tag> .` then `docker push`), set `UX_SAFE_WEB_IMAGE` in `.env.safe`, and run:

```bash
docker compose --env-file .env.safe -f docker-compose.safe.prebuilt.yml pull
docker compose --env-file .env.safe -f docker-compose.safe.prebuilt.yml up -d
```

Details: [`docs/safe-mode-docker.md`](docs/safe-mode-docker.md) (section B).

### UX research deliverables (saved from synthesis)

After running the **UX research report** task in **Synthesis**, use **Save to project** to persist the research plan, personas, journey steps, usability tasks (with optional highlight evidence), and recommendations (as **roadmap** items). Open **Deliverables** on the project to review and link more quotes. Apply the DB migration that adds these tables (`npm run prisma:migrate`).

### AI README refresh

On a project’s **README** page:

- **Refresh README from project (AI)** updates the living doc from the current revision plus Postgres (interviews, themes, insights, deliverables, roadmap, **participants**, synthesis history). It skips the LLM when there is **no activity** since the last published revision.
- **Generate initial README (AI)** always requests a PM-style **first draft** (goals, participants, evidence snapshot, status)—handy for an empty README.

Both use the same `readme-refresh` queue. The worker requests **JSON mode** when supported, retries once on parse failure, then uses a **markdown-only** fallback so you usually still get a full suggestion. Details, parse-error notes, and `README_AI_AUTO_APPLY` are in [`docs/SETUP.md`](docs/SETUP.md). External agent libraries (e.g. [agency-agents](https://github.com/msitarzewski/agency-agents)) are optional inspiration for prompt tuning only.

### Project chat (OpenViking)

Each project now has a **Chat** page that answers questions using OpenViking retrieval scoped to that project’s `viking://resources/ux-platform/<projectId>/` data. It calls **`LM_SERVER_BASE_URL`** via OpenAI-compatible chat completions; models are selected from the in-app picker (`NEXT_PUBLIC_LM_CHAT_MODEL_ID`, etc.). Enable **`PROJECT_CHAT_DEBUG`** to inspect empty replies and prompt sizing.

---

## Summary table

| What            | Command | When |
|-----------------|--------|------|
| Web             | `npm run dev` | Always for local UI |
| Web (local-first env) | `npm run dev:docker` | When using `.env.docker` (Docker DB/Redis + Ollama on host) |
| Worker          | `npm run worker` | Always for analyze / synthesis / embeddings / README AI refresh (builds deps first) |
| Worker (local-first env) | `npm run worker:docker` | Same, with `.env.docker` (builds deps first) |
| Local-full Docker | `docker compose -f docker-compose.local.yml -f docker-compose.local.nobuild.yml up -d` (prebuilt `:local` images), or `-f docker-compose.local.build.yml up -d --build` to rebuild | Postgres + Redis + web + worker; Ollama on host |
| OpenViking      | `python -m openviking_cli.server_bootstrap --host 127.0.0.1 --port 1933 --config openviking/ov.conf` | If `OPENVIKING_ENABLED=true` |
| Redis           | (your provider or `redis-server` / Docker) | Always for queued jobs |
| Prisma          | `npm run prisma:generate` / `npm run prisma:migrate` | After clone or schema changes |

---

## More documentation

- Environment variables, Redis, local LLM: [`docs/SETUP.md`](docs/SETUP.md)  
- OpenViking integration + testing checklist: [`docs/openviking.md`](docs/openviking.md), [`docs/openviking-testing.md`](docs/openviking-testing.md)  
- Worker env template: [`apps/worker/.env.example`](apps/worker/.env.example)
- Safe/manual Docker runbook: [`docs/safe-mode-docker.md`](docs/safe-mode-docker.md)

---

## Useful npm scripts (root)

| Script | Purpose |
|--------|---------|
| `npm run dev` | Web app with root `.env` |
| `npm run dev:docker` | Web app with root `.env.docker` (local-first; create from `.env.docker.example`) |
| `npm run worker` | Full `build:worker`, then run worker with root `.env` |
| `npm run worker:docker` | Full `build:worker`, then run worker with `.env.docker` |
| `npm run dev:worker` | Same as `npm run worker` (full build, then start) |
| `npm run build:worker` | Compile worker deps + worker (`tsc`; run `npm run prisma:generate` after Prisma schema / `packages/db` changes) |
| `npm run build:worker:fast` | Alias of `build:worker` |
| `npm run build:web` | Production build of web |
| `npm run prisma:generate` | Generate Prisma client |
| `npm run prisma:migrate` | Run migrations (dev) |
| `npm run lint` | Lint web app |
