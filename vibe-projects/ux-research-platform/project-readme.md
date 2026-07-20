# Project README (short overview)

## What this is
An end-to-end **UX research platform** for collecting qualitative evidence (interviews, feedback, highlights), turning it into **structured insights** (chunks, codes, observations, themes), and producing **deliverables** (recommendations, roadmaps, memos) with optional **grounded AI chat**.

## Tech stack
- **Web app**: Next.js (App Router) + React + TypeScript (`apps/web`)
- **Worker**: Node.js + TypeScript background worker (`apps/worker`)
- **Database**: PostgreSQL + Prisma (`packages/db`)
- **Queue**: Redis + BullMQ (worker jobs)
- **AI / LLM**:
  - Local OpenAI-compatible endpoints (commonly **Ollama**) or hosted providers (routing via env)
  - Structured JSON outputs (Zod/JSON Schema) for workflow tasks (`packages/ai`)
  - Optional local RAG augmentation (pgvector/unified retrieval) and optional **OpenViking** for extra context / semantic find

## Core features & capabilities
- **Evidence capture**
  - Interviews with transcripts; highlights and analysis chunks
  - Feedback items (and associated evidence)
- **Analysis + synthesis**
  - Chunking and coding pipelines (LLM-assisted)
  - Extract **observations** and themes from evidence
  - Generate **recommendations** (optionally linked back to specific observation IDs)
  - Produce longer-form synthesis outputs (executive memo style), journeys, IA trees, personas (workflow-dependent)
- **Pro Workbench workflows**
  - Graph-based workflows that connect inputs (sessions/chunks/observations) to LLM engines and output nodes
  - Built-in presets (e.g. **observations → recommendations**) and persisted outputs saved to the project
- **Project chat (grounded)**
  - Project-level chat answers with citations / grounded sources when enabled
  - Sources can include chunks, observations, and recommendations
- **Traceability**
  - Evidence links (e.g. observation → recommendation “supports”) for provenance and review

## Project map (evidence → observation → recommendation)
The **Project map** is a 3-lane graph view that helps you **trace decisions back to evidence**:
- **Evidence lane**: analysis chunks, highlights, manual evidence, and survey evidence.
- **Observations lane**: research findings (often tagged with themes).
- **Recommendations lane**: actionable outcomes (status/priority/effort) that should be supported by observations.

### How it works
- **Data model**: links are stored as rows in `EvidenceLink` and rendered into nodes + edges by `loadProjectMapData`.
- **Allowed link directions** (enforced server-side):
  - evidence → observation (chunks, highlights, manual evidence, survey evidence)
  - observation → recommendation (and roadmap-item variants)
- **Polarity + weight**: each link can be marked **PROVES**, **DISPROVES**, or **NEUTRAL** (with an optional weight). The map aggregates these into a simple signed score per observation/recommendation (\(score = proves - disproves\)) and supports filters like “min links” and “contested only”.
- **UI flow**: selecting a card opens a side panel where you can create/remove links; the map refreshes from the server and also keeps an optimistic state during linking.

### Key endpoints (used by the UI)
- `GET /api/v1/projects/:projectId/project-map/data`: returns the current map graph (nodes + edges).
- `POST /api/v1/projects/:projectId/project-map/links`: creates/updates a single link (sets relationship type based on polarity).
- `DELETE /api/v1/projects/:projectId/project-map/links`: removes a single link (handles special cases like highlight↔observation).

## How AI recommendations are generated (high level)
In the Pro Workbench preset **“Observations → recommendations”**, the worker sends the LLM a list of saved observations formatted like:
`- [<observationId>] Name: summary`
Then it asks for **JSON-only** output shaped as:
`{ "recommendations": [ { "title", "description", "status?", "observationIds?" } ] }`
When observation linking is in scope, each recommendation must include **non-empty `observationIds`** referencing the exact bracketed IDs from the input evidence. The worker persists the recommendations and creates evidence links back to the supporting observations.

## Running locally (quick)
This repo supports a “local-first” setup (Docker Postgres/Redis + local LLM) and a standard dev setup (your own Postgres/Redis). For detailed instructions, see:
- **Setup / env vars / Redis / LLM**: `docs/SETUP.md`
- **OpenViking (optional)**: `docs/openviking.md`
- **Docker local profiles**: `README.md` (long-form)

Minimal flow (repo root):
1. Install deps: `npm install`
2. Prisma: `npm run prisma:generate` and `npm run prisma:migrate`
3. Start web: `npm run dev`
4. Start worker (jobs): `npm run worker`

