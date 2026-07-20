/**
 * Maps MCP tool names to application HTTP API routes (relative to `UX_PLATFORM_API_BASE_URL`).
 * The MCP server process calls these endpoints; it must not query Postgres directly.
 */
export const MCP_TOOL_API_ROUTES = {
  search_chunks: (projectId: string) =>
    `/api/v1/projects/${projectId}/ai/chunks/search`,
  get_chunk: (projectId: string, chunkId: string) =>
    `/api/v1/projects/${projectId}/ai/chunks/${chunkId}`,
  search_codes: (projectId: string) =>
    `/api/v1/projects/${projectId}/ai/codes/search`,
  get_codebook: (projectId: string) =>
    `/api/v1/projects/${projectId}/ai/codebook`,
  search_observations: (projectId: string) =>
    `/api/v1/projects/${projectId}/ai/observations/search`,
  get_observation_evidence: (projectId: string, observationId: string) =>
    `/api/v1/projects/${projectId}/ai/observations/${observationId}/evidence`,
  search_recommendations: (projectId: string) =>
    `/api/v1/projects/${projectId}/ai/recommendations/search`,
  get_recommendation_chain: (projectId: string, recommendationId: string) =>
    `/api/v1/projects/${projectId}/ai/recommendations/${recommendationId}/chain`,
  get_insight_bundle: (projectId: string) =>
    `/api/v1/projects/${projectId}/ai/insight-bundle`,
  export_evidence_bundle: (projectId: string) =>
    `/api/v1/projects/${projectId}/ai/evidence-bundle/export`
} as const;
