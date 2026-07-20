# OpenViking integration (UX Research Platform)

This app can optionally send **job context** to [OpenViking](https://github.com/volcengine/OpenViking) (a context database with a `viking://` filesystem and L0/L1/L2 tiers) for **tiered summaries**, **semantic `find`**, and a **debug trace** stored on synthesis jobs.

**Run order:** see the root [`README.md`](../README.md) **Quick start** (OpenViking is optional; web + worker + Redis are required for full behavior).

**Embeddings:** use the **same** provider and **768-dim** model as the app’s RAG (`EMBEDDING_PROVIDER=ollama`, `LM_SERVER_*`); configure `embedding.dense` in `ov.conf` to point at that OpenAI-compatible `/v1/embeddings` base.

## Prerequisites

- Python 3.10+ and `pip install openviking` (see upstream README).
- Run the HTTP server (default **port 1933**):

```bash
openviking-server
# or (Windows / when Scripts not on PATH):
python -m openviking_cli.server_bootstrap --host 127.0.0.1 --port 1933 --config openviking/ov.conf
```

Verify: `curl http://localhost:1933/health` → `{"status":"ok"}`.

### Windows: startup fails with `WinError 87` / `os.kill` / `process_lock`

OpenViking writes a lock file under your configured workspace (e.g. `openviking/.workspace/.openviking.pid`). On Windows, checking “is PID still alive” can throw if the PID is **stale** (old server crashed) or **invalid**. **Preferred:** start via [`openviking/run_server.py`](../openviking/run_server.py), which patches the PID check so stale locks are cleared like on Unix:

```bash
python openviking/run_server.py --host 127.0.0.1 --port 1933 --config openviking/ov.conf
```

**Manual fix:** stop any running OpenViking, then **delete** `openviking/.workspace/.openviking.pid` (or remove the whole `openviking/.workspace` folder if you don’t need the data) and start the server again.

## Configuration

### 1) OpenViking server (`ov.conf`)

**Project-local (recommended here):** copy [`openviking/ov.conf.example`](../openviking/ov.conf.example) to `openviking/ov.conf` in the repo root (same folder as the example). That file is **gitignored** (`openviking/ov.conf` + `openviking/.workspace/`). Use **UTF-8 without BOM** (PowerShell `Set-Content -Encoding utf8` adds a BOM that breaks OpenViking’s JSON loader).

Alternatively, put the file anywhere (e.g. `~/.openviking/ov.conf`) and pass `--config` when starting the server.

Set in the JSON:

- `storage.workspace` – persistent directory for OpenViking data
- `embedding.dense` – provider + model + dimension (must match the embedding API you use)
- `vlm` – a chat-capable model (used by OpenViking for processing; can be OpenAI-compatible)

### 2) This monorepo (worker + web)

| Variable | Purpose |
|----------|---------|
| `OPENVIKING_ENABLED` | `true` or `1` to turn on ingestion + retrieval |
| `OPENVIKING_SUPPLEMENTAL` | Optional — when **`true`/`1`** with `OPENVIKING_ENABLED`, synthesis/workflow augment, readme refresh OV snippets, and project chat **also** merge OpenViking **`find`** (otherwise **Postgres local RAG only**). |
| `OPENVIKING_URL` | Base URL of the server (default `http://127.0.0.1:1933`) |
| `OPENVIKING_API_KEY` | Root key from `ov.conf` or a **user key** from the Admin API (see below) |
| `OPENVIKING_ACCOUNT` / `OPENVIKING_USER` | When using the **root** key, recent OpenViking builds require **both** on tenant routes (`resources`, `find`, `fs/ls`, …). Not needed if `OPENVIKING_API_KEY` is a user key. |
| `OPENVIKING_AGENT` | Optional → `X-OpenViking-Agent` |
| `OPENVIKING_FETCH_HEADERS_TIMEOUT_MS` / `OPENVIKING_FETCH_BODY_TIMEOUT_MS` | Optional. Applies to the **worker** OpenViking client (`apps/worker/src/openviking-node-fetch.ts`, Undici `Agent`). **`POST /api/v1/resources` with `wait: true`** may not return headers until ingest finishes. Defaults **900000** ms (15 min). The web app uses plain `fetch` for OpenViking (no Undici) so Next.js/Turbopack can bundle. |

**Auth (upstream):** [Authentication](https://docs.openviking.ai/en/guides/04-authentication) — with a root key you must either (a) set `OPENVIKING_ACCOUNT` + `OPENVIKING_USER` to a tenant that exists, or (b) put only a **user key** in `OPENVIKING_API_KEY` (tenant is derived from the key).

### One-time bootstrap (root key + tenant headers)

If you use the same `root_api_key` as in `ov.conf` / Docker, create a workspace and first admin once (ids must match `OPENVIKING_ACCOUNT` / `OPENVIKING_USER`, defaulting here to `ux-platform` / `local`):

```bash
curl -s -X POST "http://127.0.0.1:1933/api/v1/admin/accounts" \
  -H "X-API-Key: YOUR_ROOT_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"account_id\":\"ux-platform\",\"admin_user_id\":\"local\"}"
```

The response includes a `user_key`. You can either keep using the root key **with** account/user env vars, or set `OPENVIKING_API_KEY` to that **user key** and omit `OPENVIKING_ACCOUNT` / `OPENVIKING_USER`.

### Manual checks

1. Health (no auth): `curl -s http://127.0.0.1:1933/health` → `{"status":"ok"}`.
2. Tenant-scoped list with root key + headers:  
   `curl -s "http://127.0.0.1:1933/api/v1/fs/ls?uri=viking%3A%2F%2F" -H "X-API-Key: YOUR_ROOT_KEY" -H "X-OpenViking-Account: ux-platform" -H "X-OpenViking-User: local"` → JSON `status` not `error`.

Staging files for ingestion are written under the system temp directory (`os.tmpdir()`), then passed to OpenViking’s `POST /api/v1/resources` as a **local directory** path.

## What runs when enabled

| Workflow | Behavior |
|----------|----------|
| **AI README refresh** | Worker job `readme-refresh`: when OpenViking is **enabled, healthy, and** **`OPENVIKING_SUPPLEMENTAL=true`**, reads existing **`memory/`** and **`evidence-graph/`** trees (no extra ingest). Adds capped **`content/overview`** plus **`find`** hits to the LLM user prompt (`README_OPENVIKING_CONTEXT_MAX_CHARS`, default 4000). Otherwise **Postgres + LM** only. |
| **Synthesis** | **Postgres unified RAG** (evidence + artifacts) is always prepended when embeddings are configured. **OpenViking** pack + **`find`** runs only when **supplemental** is on (see `augmentPromptWithOpenViking` in `synthesis-impl.ts`). `openVikingTrace` is stored when OV runs. |
| **Project chat** | **Primary:** embed query → search **`ResearchEmbedding` + `ArtifactRetrievalChunk`** in Postgres. **Optional:** when **`OPENVIKING_SUPPLEMENTAL`**, also run **`find`** and merge. Overview/digest still from Postgres. |
| **Project memory (capsule)** | Web records **high-signal events** in Postgres (`ProjectActivity`) on interview create, participant create, and transcript import, then enqueues a **debounced** BullMQ job (`openviking-memory` queue, job id `ov-memory:<projectId>`). The worker stages **`memory/`** (`digest.md`, capped `events/*.md`) and **`entities/`** (compact `interviews/*.meta.md`, `participants/*.meta.md`) under `viking://resources/ux-platform/<projectId>/`. Requires **Redis + worker** like other queues. |
| **Interview analysis** | After analysis, transcript + highlight quotes are ingested under `.../interviews/<interviewId>/` (observability). |
| **Auto-link** | After pgvector shortlist, optionally narrows further using OpenViking `find` over per-highlight `.txt` files (falls back if OpenViking is down). |
| **Evidence graph (canonical)** | The worker and web rebuild a **project-scoped** tree at `viking://resources/ux-platform/<projectId>/evidence-graph/` from Postgres: `evidence/<chunkId>.md`, `observations/<observationId>.md`, `recommendations/<recommendationId>.md`, plus `chain_index.json`. Triggers: after **LLMCode** completes, after **apply-observations** (async). This is the preferred **single truth** for project chat semantic search over coded chunks and linked observations. |
| **Synthesis trace** | Legacy synthesis jobs attach **`evidenceTrace`** on `SynthesisJob.outputData`: `inputHighlightIds`, `inputChunkIds` (from highlight→chunk resolution), and `embeddingSourceIds` from RAG retrieval. |

### Canonical evidence graph vs job-scoped packs

- **Per-job** packs under `synthesis/<jobId>/` remain useful for **audit** and history; expect multiple trees over time.
- **Evidence graph** uses **stable filenames** (entity ids) so each re-sync targets the same logical documents. If upstream OpenViking **appends** on re-ingest instead of replacing, you may still see duplicate `find` hits; **project chat** merges hits by **canonical id** (evidence/observation/recommendation path) and keeps the best score.

### Caps and retention (anti-bloat)

- **Workbench ingest** (`synthesis/<jobId>/workbench-results/`): JSON bodies are capped in code (`OPENVIKING_WORKBENCH_SUMMARY_JSON_MAX`, `OPENVIKING_WORKBENCH_NODE_OUTPUTS_JSON_MAX` in [`packages/db/src/openviking-memory-caps.ts`](../packages/db/src/openviking-memory-caps.ts)).
- **Memory events**: only the latest `PROJECT_MEMORY_EVENT_FILES_MAX` activities are written as separate `memory/events/*.md` files per sync; older rows remain in Postgres for the digest.
- **Entity stubs**: capped counts per sync for interviews and participants (same caps module).
- **Synthesis history**: many per-job packs under `synthesis/` can still enlarge the OpenViking workspace; pruning old job URIs is **not** automated here—verify upstream delete/replace semantics before scripting cleanup.

### Project chat API

- `POST /api/v1/projects/<projectId>/chat` prefers **`find`** on the evidence graph URI, merges with project-wide results, **dedupes** hits, then resolves **PostgreSQL chains** (chunk → observation → recommendation) for sources and for an `EVIDENCE_CHAINS` prompt block.
- `GET /api/v1/projects/<projectId>/evidence-chain?chunkId=<id>` or `?observationId=<id>` returns `{ chain, fullText, links }` for the sources drawer (full quote + workspace links).

## Debugging

- Synthesis page: expand **OpenViking trace** when present.
- Or `GET /api/v1/projects/<projectId>/synthesis/openviking-trace?jobId=<id>` (job must belong to the project).

### `POST /api/v1/resources`: `failed to rename` … `Access is denied`

OpenViking first materializes ingested content under a **temp** directory under `storage.workspace`, then **renames** it into `…/resources/ux-platform/…`. If that rename fails with **Access is denied** (or `EPERM`), the problem is **on the OpenViking host** (permissions, volume, or locks), not in the UX worker’s TypeScript.

**Typical causes**

- **Docker volume permissions** — the process inside the OpenViking container cannot write or replace directories under the workspace volume (e.g. named volume mounted at `/var/lib/openviking` in [`docker-compose.local.openviking.yml`](../docker-compose.local.openviking.yml)). Try recreating the volume after `docker compose down -v` (dev only; wipes OV data), or inspect ownership inside the container.
- **Read-only or restrictive bind mount** for `storage.workspace` in `ov.conf`.
- **Antivirus / Windows Defender** scanning or locking files under the workspace path (including Docker Desktop’s Linux VM paths when errors show `…\viking\ux-platform\…`).
- **Stale or locked target** — an existing `resources/ux-platform/…/workbench-results` (or `evidence-graph`) tree left open by another process; stop other OpenViking or indexing jobs, then retry.

**Path ingest and the worker**

- `POST /api/v1/resources` sends a **filesystem `path`** the OpenViking **server** must read. If the worker runs on the **Windows host** and OpenViking runs in **Docker** without a **shared** staging mount, ingest is unreliable. Use the [`docker-compose.local.openviking.yml`](../docker-compose.local.openviking.yml) pattern (shared `ux_ov_staging` for web/worker + OV) or run OpenViking on the **same machine** as the worker with a visible workspace.

## Testing

See [`openviking-testing.md`](./openviking-testing.md).

## References

- OpenViking README: https://github.com/volcengine/OpenViking  
- Server quickstart: https://github.com/volcengine/OpenViking/blob/main/docs/en/getting-started/03-quickstart-server.md  
