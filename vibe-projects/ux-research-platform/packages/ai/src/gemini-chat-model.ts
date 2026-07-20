/** Strip optional `models/` prefix from Generative Language API-style ids. */
export function normalizeGeminiModelIdForApi(modelId: string): string {
  const t = modelId.trim();
  return /^models\//i.test(t) ? t.replace(/^models\//i, "").trim() : t;
}

/** True when `modelId` should use Google Generative Language (Gemini) chat. */
export function isGeminiGenerativeLanguageModelId(modelId: string): boolean {
  return normalizeGeminiModelIdForApi(modelId)
    .toLowerCase()
    .startsWith("gemini-");
}
