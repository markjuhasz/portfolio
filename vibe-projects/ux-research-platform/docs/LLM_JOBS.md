# LLM job inventory (local-first)

This document maps **where** LLM calls run and **which queue or HTTP path** triggers them. Use it when tuning `LLM_MODEL`, `LLM_MODEL_SMALL`, timeouts, and routing. See **[MODEL_ROUTING.md](./MODEL_ROUTING.md)** for per-task model env vars and input/token budgets.

## Web (Next.js API)

| Path | Behavior |
|------|----------|
| `POST /api/v1/projects/[projectId]/chat` | Inline OpenAI-compatible chat + OpenViking retrieval; optional minimal Ollama native path. |
| `POST /api/v1/interviews/[id]/analyze-summary` | Queues BullMQ `interview-analysis` with `mode: summary`. |
| `POST /api/v1/interviews/[id]/analyze-highlights` | Same queue, highlights mode. |
| `POST /api/v1/interviews/[id]/analyze` | Same queue, default `both`. |
| `POST /api/v1/projects/[projectId]/synthesis/run` | Queues `synthesis`. |
| `POST /api/v1/projects/[projectId]/synthesis/run-workflow` | Queues `synthesis` (workflow graph). |
| `POST /api/v1/projects/[projectId]/readme/refresh-queue` | Queues `readme-refresh`. |

## Worker (BullMQ)

| Queue | Processor | LLM usage |
|-------|-----------|-----------|
| `interview-analysis` | `apps/worker/src/index.ts` | Summary (map/reduce module), speaker segmentation, legacy theme/highlight helpers. |
| `synthesis` | `synthesis-impl.ts`, `workflow-synthesis.ts` | Legacy + workflow LLM nodes, evidence selection, RAG query embed. |
| `readme-refresh` | `readme-refresh-impl.ts` | README draft/refresh completions. |
| `embeddings` | `embeddings.ts` | `embedTextsForRag` (no chat completion). |
| `openviking-memory` | `openviking-memory-impl.ts` | HTTP sync only (no chat LLM). |

## Shared packages

| Package | Role |
|---------|------|
| `@ux-platform/ai` | `getChatCompletionEnv`, `createChatCompletionClient`, embeddings-rag, task routing helpers. |
| `@ux-platform/db` | RAG/pgvector 768-dim assumptions. |

## OpenViking

Augments prompts and retrieval for chat/synthesis; not an LLM provider. Bounded context is critical for local models.
