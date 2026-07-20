# Model routing and job budgets (local LLM)

This repo routes OpenAI-compatible chat calls to **task-specific model ids** and **fixed budgets** (max tokens, temperature, input caps) so small models can handle structured steps and larger models handle narrative synthesis.

**UI model pickers** (project chat, classic synthesis form, Workbench Pro) use a **unified catalog** from `computeLlmModelCatalog()` / `GET /api/v1/llm/models`: built-in defaults plus **live discovery** when enabled (by default, whenever a catalog backend env is present; see `docs/SETUP.md` for `ENABLE_LLM_MODEL_DISCOVERY`). That catalog does **not** change worker routing; jobs still use the env overrides and tier defaults in the tables below unless you align `LLM_MODEL` / task envs with ids from your server.

**OpenAI-compatible chat target** (project chat, interview tooling, worker jobs that use `createChatCompletionClient`) follows **`LLM_CHAT_PROVIDER`**: `local` → `LM_SERVER_*`, `groq` → Groq API. Task-specific model env vars still apply to which **model id** is sent to that target.

## Tier defaults

| Tier | Typical env | Role |
|------|-------------|------|
| Primary | `LLM_MODEL` | Summaries, synthesis prose, highlights/themes when not overridden, chat default |
| Small / extraction | `LLM_MODEL_SMALL` or `LLM_MODEL_EXTRACTION` | Chunk JSON in interview map step, JSON-ish repairs, speaker segmentation (unless overridden) |

Optional per-pipeline overrides (all optional; fall back to tier defaults above):

| Task | Env override | Package helper |
|------|----------------|----------------|
| Interview chunk map | `INTERVIEW_CHUNK_LLM_MODEL` | `resolveLlmModelForTask("interview_chunk_map")` |
| Interview reduce | `INTERVIEW_LLM_MODEL` | `resolveLlmModelForTask("interview_reduce")` |
| Interview themes / highlights analysis | `INTERVIEW_ANALYSIS_LLM_MODEL` | `interview_themes`, `interview_highlights` |
| Speaker segmentation | `SPEAKER_SEGMENT_LLM_MODEL` | `speaker_segmentation` |
| README AI refresh | `README_LLM_MODEL` | `readme_refresh` |
| Synthesis workflow | `SYNTHESIS_LLM_MODEL` | `synthesis_workflow` |
| Evidence selection | `EVIDENCE_SELECTION_LLM_MODEL` | `evidence_selection` |
| LLMCode batches | `LLMCODE_LLM_MODEL` | `llmcode_batch` |
| Theme clustering | `CLUSTER_THEMES_LLM_MODEL` | `cluster_themes` |
| JSON repair pass | `JSON_REPAIR_LLM_MODEL` | `json_repair` |

Set **`LLM_CASCADE_ON_FAILURE=true`** only if you intentionally want escalation behavior; gates must still prevent bad outputs from persisting.

## Budget presets

Budgets live in `@ux-platform/ai` (`budgetForTask`). Override numeric caps with env vars such as:

- `INTERVIEW_SUMMARY_CHUNK_CHARS`, `INTERVIEW_MAP_MAX_TOKENS`, `INTERVIEW_REDUCE_MAX_TOKENS`
- `INTERVIEW_ANALYSIS_CHUNK_CHARS`, `INTERVIEW_HIGHLIGHTS_MAX_TOKENS`, `INTERVIEW_THEMES_MAX_TOKENS`
- `SPEAKER_SEGMENT_MAX_TOKENS`, `README_LLM_MAX_TOKENS`
- `WORKER_LLM_MAX_TOKENS_DEFAULT`, `WORKER_LLM_TIMEOUT_MS`
- `LLMCODE_LLM_TIMEOUT_MS` (batch timeout for slower local models)

Embeddings use **`LM_SERVER_EMBEDDING_MODEL`** with **768-dimensional** vectors for pgvector; see `docs/SETUP.md`.

## Structured JSON outputs (local servers)

Some pipelines call OpenAI-compatible **`response_format` JSON Schema** or **`json_object`**, and optionally **Ollama native** JSON Schema on `/api/chat`.

| Env | Effect |
|-----|--------|
| `LM_VLLM_STRUCTURED_EXTRA_BODY=1` | For **vLLM**, also sends `extra_body.structured_outputs` on chat completions (mirrors schema / grammar-style constraints when using `@ux-platform/ai` contracts). Off by default; enable when your stack is vLLM with structured outputs support (e.g. Gemma-class models behind vLLM). |
| `LM_OLLAMA_NATIVE_STRUCTURED=1` | Force **Ollama native** `/api/chat` + `format` JSON Schema when the OpenAI base URL maps to Ollama (`…:11434/…`). |
| `LM_OLLAMA_NATIVE_STRUCTURED=0` | Disable native Ollama structured mode even on port 11434 (OpenAI shim only). |

If unset, native Ollama structured mode is **auto-enabled** when the base URL looks like Ollama’s OpenAI shim on **11434** (`shouldUseOllamaNativeStructured` in `@ux-platform/ai`).

## Model fit (local)

- **Sub‑1B / tiny instruct** (`qwen3.5:0.8b` class): best for **short JSON**, classification, chunk-level notes.
- **Primary** (`gemma4:e4b` or similar): use for **multi-paragraph** summaries, heavy synthesis, large label spaces (LLMCode), and **full RAG project chat** when quality matters.

Exact tags depend on your Ollama/LM Studio registry.
