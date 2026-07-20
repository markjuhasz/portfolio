/** Central caps for OpenViking project memory staging and chat digest. */

export const PROJECT_ACTIVITY_SUMMARY_MAX = 512;

/** Max activity rows loaded for digest / staging. */
export const PROJECT_ACTIVITY_QUERY_LIMIT = 200;

/** One markdown file per recent activity under memory/events/. */
export const PROJECT_MEMORY_EVENT_FILES_MAX = 120;

/** Max chars for a single event stub file body. */
export const PROJECT_MEMORY_EVENT_FILE_BODY_MAX = 2048;

/** Max interview entity stubs ingested per sync. */
export const PROJECT_MEMORY_ENTITY_INTERVIEW_MAX = 80;

/** Max participant entity stubs per sync. */
export const PROJECT_MEMORY_ENTITY_PARTICIPANT_MAX = 200;

/** Max chars per entity .meta.md body. */
export const PROJECT_MEMORY_ENTITY_FILE_MAX = 4096;

/** Chat digest from Postgres (default / full retrieval). */
export const PROJECT_CHAT_DIGEST_MAX_DEFAULT = 1500;
export const PROJECT_CHAT_DIGEST_MAX_FULL = 4000;

/** OpenViking L1 overview appended to digest (memory subtree only). */
export const PROJECT_CHAT_MEMORY_OVERVIEW_MAX = 600;

/** Workbench JSON staged for OpenViking (anti-bloat). */
export const OPENVIKING_WORKBENCH_SUMMARY_JSON_MAX = 32_000;
export const OPENVIKING_WORKBENCH_NODE_OUTPUTS_JSON_MAX = 120_000;
