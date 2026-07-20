/** MCP / prompt catalog ids (stable names for prompts/listResources). */
export const RESEARCH_AI_PROMPT_IDS = [
  "open-coding-pass",
  "evidence-backed-summary",
  "recommendation-with-supporting-quotes",
  "executive-summary-from-coded-chunks",
  "trace-insight-to-evidence",
  "recommendation-to-requirements"
] as const;

export type ResearchAiPromptId = (typeof RESEARCH_AI_PROMPT_IDS)[number];

export const RESEARCH_AI_RESOURCE_URIS = {
  codebook: "research-ai://project/{projectId}/codebook",
  transcripts: "research-ai://project/{projectId}/transcripts",
  reportTemplates: "research-ai://project/{projectId}/report-templates",
  researchNotes: "research-ai://project/{projectId}/research-notes",
  methodologyNotes: "research-ai://project/{projectId}/methodology-notes",
  observations: "research-ai://project/{projectId}/observations",
  recommendations: "research-ai://project/{projectId}/recommendations"
} as const;
