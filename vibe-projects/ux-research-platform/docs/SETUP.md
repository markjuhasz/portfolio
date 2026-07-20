# Setup guide

For a single checklist of **every process to start** (web, worker, OpenViking, Redis), see the **[Quick start](../README.md#quick-start)** section in the repo root `README.md`.

**Local-first (Docker + Ollama on host):** see **[Local-first stack](../README.md#local-first-stack-envdocker--docker-compose)** in `README.md` — [`.env.docker.example`](../.env.docker.example), `docker-compose.local.yml`, and `npm run dev:docker` / `npm run worker:docker`.

See **[MODEL_ROUTING.md](./MODEL_ROUTING.md)** for task→model env overrides and token/input budgets.

This document covers environment variables, Redis, and **Ollama-compatible** local LLMs (any OpenAI-compatible `/v1` server; **Ollama** is the default we test against).

### Docker Postgres (compose + Prisma)

- The DB image **must ship `pgvector`** so migration `20260320120000_research_embedding_pgvector` can run (`CREATE EXTENSION vector;`). Root `Dockerfile.postgres` is based on `pgvector/pgvector`.
- After Postgres is healthy, apply migrations from the repo root (same `DATABASE_URL` as `.env.docker` if you dev on the host): `npm run prisma:deploy:docker`.
- **`P3009` / failed migration:** that migration failed partway because `vector` was missing or the DB was half-updated. After fixing Postgres, run  
  `npx prisma migrate resolve --rolled-back 20260320120000_research_embedding_pgvector`  
  against the same DB, then `npm run prisma:deploy:docker` again.  
  Switching Postgres image/layout can make an old data volume incompatible — for a throwaway dev DB, `docker compose down -v`, rebuild `postgres`, and redeploy migrations.

---

## 1. Environment variables

### Web app and worker (root `.env` or `.env.local`)

| Variable | Required | Description |
|----------|----------|--------------|
| `DATABASE_URL` | Yes | PostgreSQL connection string (e.g. Neon). Used by Prisma (web + worker). |
| `REDIS_HOST` | No | Redis host. Default: `127.0.0.1`. |
| `REDIS_PORT` | No | Redis port. Default: `6379`. |
| `LM_SERVER_BASE_URL` | Yes for **local** chat (`LLM_CHAT_PROVIDER=local` or unset) and for worker LLM jobs | Base URL for OpenAI-compatible **`/v1/chat/completions`**, e.g. `http://127.0.0.1:11434/v1`. Still recommended when using **Groq** for chat if you use **local embeddings** or want **hybrid model discovery** (`LM_SERVER_*` + Groq in the same catalog). |
| `LM_SERVER_API_KEY` | Often no locally | API key or placeholder (many local servers ignore it). |
| `LLM_CHAT_PROVIDER` | No | **`local`**, **`ollama`**, **`lmstudio`**, **`lm-studio`**, **`lm_studio`**: **`LM_SERVER_*`** only for web default client + worker. **`groq`**/**`cloud`**: Groq (**`GROQ_API_KEY`**). **`auto`** (default web): **`LM_SERVER_*`** if set, else Groq — **worker** additionally registers **`getChatCompletionCascade`** **\[local→Groq\]** when both are configured (**`LLM_AUTO_CLOUD_FALLBACK`** off = legacy single-target **`auto`**). Same variable read by web + worker. `SAFE_LOCAL_MODE` forces chat LLM off regardless. |
| `LLM_CLOUD_FALLBACK_MODEL` | No | Groq/OpenAI-compat **catalog** model id used on the **Groq** hop when the requested id is **local-shaped** (e.g. `gemma4:e4b`) during **\[local→Groq\]** cascade (e.g. `openai/gpt-oss-20b`). |
| `LLM_FALLBACK_MODEL` | No | Local OpenAI-compat model used when a **Groq-shaped id** (e.g. `meta-llama/...`) is requested but **`GROQ_API_KEY`** is unset, or equivalent “unreachable cloud id” cases. Default: **`gemma4:e4b`**. Worker + web (`resolvePrimaryLlmModelId` when **`LLM_MODEL`** unset). |
| `LLM_AUTO_CLOUD_FALLBACK` | No | `0`/`false`/`off`/`no`: **`auto`** does **not** register local+Groq as a cascade (same as legacy “local wins”). Default: cascade allowed when keys/URLs permit. |
| `GROQ_API_KEY` | Yes when `LLM_CHAT_PROVIDER=groq` | Groq API key (never expose to the client). Also used for **optional** extra model catalog entries when discovery is enabled and chat is local. |
| `LLM_MODEL` | No | Primary chat model id on your server (alias: deprecated `GROQ_MODEL`). When unset, defaults to **`LLM_FALLBACK_MODEL`** (default **`gemma4:e4b`**). |
| `LLM_MODEL_SMALL` or `LLM_MODEL_EXTRACTION` | No | Smaller/faster model for tight JSON extraction (chunk notes, repairs). Falls back to `LLM_MODEL`. |
| `INTERVIEW_LLM_MODEL` / `INTERVIEW_CHUNK_LLM_MODEL` | No | Interview summary reduce vs per-chunk map step overrides. |
| `INTERVIEW_LLM_TIMEOUT_MS` | No | Per-call timeout for interview LLM steps (default 600000 ms). |
| `WORKER_LLM_TIMEOUT_MS` | No | Shared worker timeout for synthesis, README, segmentation, etc. |
| `PROJECT_CHAT_LLM_TIMEOUT_MS` | No | Project chat route (default 240000 ms, max 600000 ms). |
| `PROJECT_CHAT_DEBUG` / `NEXT_PUBLIC_PROJECT_CHAT_DEBUG` | No | When `true`/`1`, successful and failed chat responses may include `llmDebug` for operators. |
| `EMBEDDING_PROVIDER` | No | **`ollama`** (canonical) — local OpenAI-compatible `/v1/embeddings` via `LM_SERVER_*`. Legacy values `lmstudio` / `lm_server` are accepted with a deprecation warning. **`groq`** and **`cloudflare`** log warnings; only local `LM_SERVER_*` embeddings are supported. |
| `LM_SERVER_EMBEDDING_MODEL` or `EMBEDDING_MODEL` | For RAG embeddings | Must output **768 dimensions** for pgvector storage. |
| `LM_EMBEDDING_TRANSPORT` | No | **`auto`** (default): when `LM_SERVER_BASE_URL` looks like Ollama’s `…/v1` shim, use native Ollama **`POST /api/embed`**; otherwise OpenAI-compatible **`…/v1/embeddings`**. Set **`openai`** or **`ollama_native`** to force. |
| `OPENVIKING_SUPPLEMENTAL` | No | When **`true`/`1`/`yes`** with **`OPENVIKING_ENABLED`**, synthesis/workflow augment, **readme-refresh** OpenViking extras, and **project chat** also merge OpenViking **`find`** hits. Default behavior is **local-first Postgres RAG only**. |
| `EMBEDDING_TIMEOUT_MS` | No | Abort timeout for embedding HTTP calls (default 120000 ms). |
| `README_AI_AUTO_APPLY` | No | If `true` or `1`, the worker **applies** AI README refreshes as a new revision immediately. Default: off (creates a **pending suggestion** you accept on the README page). Worker-only. |
| `ENABLE_LLM_MODEL_DISCOVERY` | No | When `1`/`true`/`yes`, pickers always run live **`GET /api/v1/llm/models`** discovery. When **unset**, discovery still runs if `LM_SERVER_*`, `LM_SERVER_OLLAMA_ROOT`, `GROQ_API_KEY`, or `GOOGLE_API_KEY` / `GOOGLE_AI_API_KEY` is set (so local models appear without an extra flag). Set to `0`/`false`/`off` to force **static** defaults only. |
| `LM_SERVER_OLLAMA_ROOT` | No | Optional Ollama **origin** for tag discovery only, e.g. `http://host.docker.internal:11434` when the Next server cannot reach the same host as `LM_SERVER_BASE_URL` but Ollama runs on the host. |
| `LLM_MODEL_CATALOG_CACHE_MS` | No | In-memory TTL for that catalog endpoint (default `60000`; set `0` to disable caching). |
| `LLM_MODEL_DISCOVERY_TIMEOUT_MS` | No | Per-provider HTTP timeout for discovery (default `12000`, max `120000`). |
| `LLM_MODEL_DISCOVERY_LOG` | No | When `1`/`true`/`yes`, logs detailed discovery steps to the **server** console (`[llm-discovery]`, `[llm-catalog]`). **Failures** for LM/Ollama/Groq/Google branches still emit `console.warn` even when this is unset. |
| `LLM_DISCOVERY_IPV4_LOCALHOST` | No | When `1`/`true`/`yes`, model-discovery `fetch` rewrites **`localhost` → `127.0.0.1`** only for catalog/list calls. Default: **off** (URLs stay as configured, e.g. `http://localhost:11434/v1`). Turn on if discovery fails with connection errors to `localhost` but the same URL works in a browser or curl. |
| `GROQ_OPENAI_BASE_URL` | No | OpenAI-compatible base for Groq (default `https://api.groq.com/openai/v1`). |
| `GOOGLE_API_KEY` / `GOOGLE_AI_API_KEY` | No | If set (with discovery enabled), **Gemini** models are listed from the Generative Language API (`v1beta/models`). Worker synthesis already uses `GOOGLE_API_KEY` for Gemini runs. |

- **Web app:** When you run `npm run dev` from the **repo root**, the root `.env` is loaded (via `env-cmd`), so `REDIS_*` and `DATABASE_URL` are available. Use **[`.env.example`](.env.example)** as a template for **local vs Groq** (`LLM_CHAT_PROVIDER`). If you run `next dev` from inside `apps/web` instead, create `apps/web/.env` or `apps/web/.env.local` with the same vars.
- **Worker:** Run from the repo root (or set env yourself) so it sees the same `.env`.

---

## 2. Redis (cloud and local)

### What Redis does here

Redis is used only as a **job queue**: when you click “Analyze interview”, run **Synthesis**, or **Refresh README from project (AI)** on the README page, the web app pushes a small message into Redis. A separate **worker** process reads those messages and runs the job. The transcript and all data stay in Postgres; Redis never stores the transcript.

### AI README refresh

- **Trigger:** Project **README** page → **Refresh README from project (AI)** or **Generate initial README (AI)**. Both enqueue the same `readme-refresh` BullMQ queue with a `mode` of `refresh` or `bootstrap`.
- **Requires:** `npm run worker` running, Redis reachable, and **`LM_SERVER_BASE_URL`** for a full LLM draft (without it, the worker still creates a **stub** suggestion: refresh appends an activity note; bootstrap builds a minimal outline from DB fields including **participants**).
- **Result:** A new **pending** `ProjectReadmeSuggestion` (`source: ai`) unless `README_AI_AUTO_APPLY=true` on the worker, in which case a new revision is written directly.
- **Parse errors:** If you used to see `(LLM parse failed; appended note.)`, that was almost always **model output** (non-JSON, fences, or truncated JSON)—not an empty README. The worker requests **`response_format: json_object`** when supported, retries once without it, then falls back to a **markdown-only** completion so you still get a usable suggestion instead of only an error appendix.
- **Bootstrap vs refresh:** **Refresh** updates the living README from the current revision and “since last revision” activity; it short-circuits with no LLM when there is **no new activity** since the last revision. **Bootstrap** always asks the model for a PM-style **first draft** (goals, participants, evidence snapshot, status) from the project snapshot—even when there is no new activity—useful for empty or minimal READMEs.
- **OpenViking (optional):** When **`OPENVIKING_ENABLED`** is set on the worker and **`OPENVIKING_SUPPLEMENTAL=true`**, and the OpenViking HTTP server is healthy, **readme-refresh** adds **bounded** excerpts to the LLM prompt: `content/overview` on **`memory/`** and **`evidence-graph/`**, plus scoped **`find`** queries (see [`docs/openviking.md`](openviking.md)). This **does not replace** structured Postgres facts in the prompt; it only adds supplemental retrieval. Total OpenViking text is capped by **`README_OPENVIKING_CONTEXT_MAX_CHARS`** (default **4000**). If OpenViking is disabled, unhealthy, or supplemental is off, refresh uses the same **Postgres + LM** path as before.
- **Agent libraries:** README prompts use short, project-local **system** strings (PM / feedback-style clarity). They are **not** copies of external repos such as [agency-agents](https://github.com/msitarzewski/agency-agents); treat those only as inspiration if you tune prompts further. Using **Feedback Synthesizer**–style tone inside **synthesis** jobs is a separate follow-up (e.g. `synthesis-impl.ts`).

### Project chat (Postgres local RAG + optional OpenViking)

- **Primary retrieval:** `POST /api/v1/projects/[projectId]/chat` embeds the user question (`LM_SERVER_EMBEDDING_MODEL`) and searches **`ResearchEmbedding`** (evidence) plus **`ArtifactRetrievalChunk`** (deliverables / workflow output) in Postgres—hybrid merge with optional English full‑text on artifact chunks.
- **Optional supplement:** When **`OPENVIKING_ENABLED`** and **`OPENVIKING_SUPPLEMENTAL=true`**, and OpenViking is healthy, the route **also** runs **`find`** and merges that context (same caps as before).
- **Model:** Defaults come from `LM_CHAT_MODEL_ID` / `NEXT_PUBLIC_LM_CHAT_MODEL_ID` and `LLM_MODEL` / UI picker (`resolveProjectChatModelId`); the **registry** still ships curated ids such as **`gemma4:e4b`**. Pickers load **`GET /api/v1/llm/models`** (cached) when discovery is enabled (see `ENABLE_LLM_MODEL_DISCOVERY` above) so listed ids match what providers report.
- **Runtime:** OpenAI-compatible **`POST /v1/chat/completions`** — target is **`LM_SERVER_*`** when `LLM_CHAT_PROVIDER=local` (default), or **Groq** when `LLM_CHAT_PROVIDER=groq`. Optional **Ollama native** `/api/chat` when **Minimal prompt** + local Ollama on port **11434** are detected.
- **Debugging:** Set `PROJECT_CHAT_DEBUG` or `NEXT_PUBLIC_PROJECT_CHAT_DEBUG` to inspect `llmDebug` (raw assistant text, finish reason, prompt size stats) on success and failure.
- **Cost controls:** concise system prompt (with hard cap for local context limits), truncated hit context, limited recent message history, bounded `max_tokens`.

### Cloud Redis (recommended)

In most setups this project uses a **managed Redis service** (e.g. Upstash, Redis Cloud, AWS ElastiCache, etc.) rather than running Redis locally.

- Configure the following in your `.env` to point to your cloud instance:
  - `REDIS_HOST` – hostname of the cloud Redis endpoint
  - `REDIS_PORT` – port of the cloud Redis endpoint
  - `REDIS_PASSWORD` – password, if your provider requires one
- In your cloud Redis dashboard, set the **eviction policy** to `noeviction` if possible. BullMQ assumes this policy so jobs are not silently evicted under memory pressure.
- On startup, the **worker** tries `CONFIG SET maxmemory-policy noeviction` once (local Redis usually allows this). Managed hosts often block `CONFIG SET` — you must set the policy in the dashboard. To skip the attempt and keep BullMQ’s warning, set `REDIS_SKIP_NOEVICTION_FIX=1` in `.env`.

> If your provider does not expose eviction policy configuration, make sure the plan you choose has enough memory headroom so keys are not evicted while queues are in use.

### Local Redis (optional for development)

You can still run Redis locally for development if you prefer. By default the app connects to `127.0.0.1:6379` when `REDIS_HOST`/`REDIS_PORT` are not set.

### How to run Redis locally

**Option A – Redis installed on your machine**

1. Install Redis: [redis.io/download](https://redis.io/download) or your package manager (e.g. `winget install Redis`, `choco install redis-64`, or WSL).
2. Start it:
   ```bash
   redis-server
   ```
   Leave this terminal open. Redis will listen on `127.0.0.1:6379`.

**Option B – Docker**

```bash
docker run -d -p 6379:6379 --name redis redis redis-server --maxmemory-policy noeviction
```

Then use `REDIS_HOST=127.0.0.1` and `REDIS_PORT=6379` (or leave them unset for defaults).

### If Redis is not running

The “Analyze interview” button will still work: you get redirected back to the interview page and see an amber message: *“Analysis could not be queued: Redis is not running.”* Start Redis (and the worker) to enable background analysis.

---

## 3. Local OpenAI-compatible LLM (Ollama default)

Interview analysis, synthesis, README refresh, and segmentation use **`LM_SERVER_BASE_URL`** + **`LM_SERVER_API_KEY`** (placeholder ok) against OpenAI-compatible **`/v1/chat/completions`**.

### Configure

```env
LM_SERVER_BASE_URL=http://127.0.0.1:11434/v1
LM_SERVER_API_KEY=ollama
LLM_MODEL=qwen3.5:2b
# Optional smaller extraction tier:
# LLM_MODEL_SMALL=qwen3.5:0.8b
# Interview summary map/reduce overrides:
# INTERVIEW_CHUNK_LLM_MODEL=qwen3.5:0.8b
# INTERVIEW_LLM_MODEL=gemma4:e4b
```

Deprecated alias: `GROQ_MODEL` → same role as `LLM_MODEL` (emits a one-time warning).

### Behaviour

- **With LM server configured**: The worker runs map/reduce interview summaries, highlight extraction, synthesis paths, README refresh, etc., against your local model ids.
- **Without LM server**: Interview summary stubs to the first ~400 characters; theme extraction may skip; README refresh uses DB-only stubs.

### Local + Groq fallback (worker LLM jobs)

When **`LLM_CHAT_PROVIDER=auto`** (default) and both **`LM_SERVER_BASE_URL`** and **`GROQ_API_KEY`** are set, worker jobs (**interview analysis, synthesis, README refresh**, speaker segmentation, etc.) register an **\[local → Groq\]** cascade: transport/model errors on the local server cause a retry on Groq **without changing one-off prompts**. Set **`LLM_CLOUD_FALLBACK_MODEL`** (e.g. `openai/gpt-oss-20b`) when the **job model id** is local-only on the first hop. **`LLM_FALLBACK_MODEL`** (default **`gemma4:e4b`**) is used when a **Groq-shaped** model id is stored but **`GROQ_API_KEY`** is missing. When the key **is** set, jobs that request a Groq-shaped id use **Groq first** (prepend or reorder the cascade) so the id is not rewritten to **`LLM_FALLBACK_MODEL`** on a local-only hop—this applies even when **`LLM_AUTO_CLOUD_FALLBACK=0`** left the worker’s default cascade as **local-only**. **`LLM_AUTO_CLOUD_FALLBACK=0`** still means “no automatic **second** hop for errors” when the cascade is a single local target; explicit Groq catalogue ids override that for routing.

The worker logs show whether one or multiple backends booted (**`createChatCascade`**).

---

## 4. Running the worker

From the repo root, with Redis running and **`LM_SERVER_BASE_URL`** set when you want real LLM output:

```bash
# Install deps if needed
npm install

# Build the worker
cd apps/worker && npm run build

# Run (from repo root, so it picks up root .env)
cd ../..
node apps/worker/dist/index.js
```

Or use your preferred way to run `apps/worker` with the same env (e.g. `npm run dev:worker` if defined in the root `package.json`).

---

## 5. Quick reference

| You want to… | Do this |
|---------------|--------|
| Run the web app only | `npm run dev` — no Redis or worker needed for browsing and editing. |
| Use “Analyze interview” or Synthesis | Point `REDIS_HOST`/`REDIS_PORT` at your cloud Redis (or start local Redis via `redis-server`/Docker), then start the worker. |
| Use LLM summaries, themes, and synthesis | Set `LM_SERVER_BASE_URL`, `LM_SERVER_API_KEY`, and `LLM_MODEL` (and optional `LLM_MODEL_SMALL`) in env; restart the worker. |
