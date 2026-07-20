# OpenViking — manual test checklist

Run with `OPENVIKING_ENABLED` **off** first (baseline), then **on** with `openviking-server` healthy (`GET /health`).

### Auth smoke (root API key)

If the server uses a **root** key, newer builds need **either** a **user key** in `OPENVIKING_API_KEY` **or** root + **`OPENVIKING_ACCOUNT` + `OPENVIKING_USER`** (see [`openviking.md`](./openviking.md) bootstrap `curl`). Quick checks: `curl http://127.0.0.1:1933/health`; then `fs/ls` with the same headers the app sends (documented there). Without a created account, tenant calls fail even with correct headers.

## Synthesis

1. Run **Extract themes** on a project with ≥2 interviews and several highlights.
2. Confirm job completes; **View raw JSON** includes `openVikingTrace` when enabled (may include `error` if server unreachable).
3. With OpenViking on and server up: trace should include `targetRoot`, `abstract`, `overview`, and `find` (shape depends on server version).
4. Compare theme names/summaries to baseline: should be broadly similar; evidence `highlightIds` must still reference real project highlights only.

## Interview analysis

1. Re-run analysis on an interview (or new upload) with `OPENVIKING_ENABLED=true`.
2. Worker logs should not show `[openviking] interview ingest failed` unless the server is down.
3. Verbatim rule unchanged: highlights must still be exact transcript substrings (check skipped non-verbatim counts in logs).

## Auto-link / evidence prefetch

1. From theme or insight linking UI, run a flow that calls `loadHighlightsForEvidenceLinking`.
2. With pgvector populated, behavior should match baseline when OpenViking is off.
3. With OpenViking on: linking should still only propose highlight IDs that exist in the project (no fabricated IDs).

## API

- `GET /api/v1/projects/:projectId/synthesis/openviking-trace?jobId=` returns 404 when trace missing, 200 with JSON when present.

## Project chat (UX-6)

1. With OpenViking **on** and healthy, open **Project chat** on a project that has coded chunks / observations / recommendations in the evidence graph.
2. Ask a question that should retrieve a **chunk** source: drawer shows chain + full quote via evidence-chain; **Open chunk in workspace** works.
3. Repeat for an **observation**-heavy query (if find returns `observations/*.md`): chain includes observation and linked recommendation when applicable.
4. Ask something that surfaces a **recommendation** (`recommendations/*.md`): drawer shows evidence → observations → recommendation; **Open recommendation in workspace** appears when links include `recommendationPath`.
5. If find returns only **synthesis** or **interview** paths (under `viking://resources/ux-platform/<projectId>/...`): each source should have **fetchUri** pointing at `openviking-resource`; opening the source loads **L2** text from OpenViking (or a clear error if the URI cannot be read).
6. Toggle **Full sources** (client `retrievalDepth: full`): response should include `retrievalDepth: "full"`; answers may use longer grounded excerpts (spot-check verbatim vs summary expectations per UX-21).
7. With `OPENVIKING_ENABLED=false` or server down: chat still responds; `retrievalState` reflects disabled/unhealthy; sources may be empty.
8. **Project digest:** With OpenViking off or unhealthy, the assistant prompt should still include a **Postgres-backed** overview (counts + recent `ProjectActivity` lines) in `OPENVIKING_OVERVIEW`—not empty solely because OpenViking is down.

## Project memory sync

Prerequisites: **Redis** running, **worker** running, `OPENVIKING_ENABLED=true`, OpenViking server healthy.

1. **Interview created:** `POST /api/v1/interviews` with a valid `projectId`. Worker log should eventually show `[openviking-memory] synced <projectId>` (after debounce delay).
2. **Participant created:** `POST /api/v1/participants` with `projectId`. Same log expectation.
3. **Transcript import:** `POST /api/v1/interviews/:id/transcript-import` with `rawText` (non-segmentation path or segmentation path). Activity rows should appear; memory sync should run.
4. In OpenViking workspace (or via `find`), confirm paths exist under `viking://resources/ux-platform/<projectId>/memory/digest.md` and `…/entities/interviews/*.meta.md` after the above.

## Regression targets

- No change to Prisma evidence ID validation or verbatim quote enforcement.
- pgvector RAG remains primary retrieval; OpenViking is additive / optional narrowing.
