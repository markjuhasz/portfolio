import type { LlmCatalogEntry, LlmCatalogProviderKind } from "@ai/llm-model-catalog";

const GROUP_LABEL: Record<LlmCatalogProviderKind, string> = {
  ollama: "Ollama",
  openai_compatible: "OpenAI-compatible",
  groq: "Groq",
  google: "Google Generative AI",
  curated: "Defaults"
};

const GROUP_ORDER: LlmCatalogProviderKind[] = [
  "curated",
  "ollama",
  "openai_compatible",
  "groq",
  "google"
];

export function normalizeModelPickerEntries(
  models: {
    id: string;
    label: string;
    providerKind?: LlmCatalogProviderKind;
    recommended?: boolean;
  }[]
): LlmCatalogEntry[] {
  return models.map(m => ({
    id: m.id,
    label: m.label,
    providerKind: m.providerKind ?? "curated",
    recommended: m.recommended
  }));
}

export function groupLlmCatalogModelsForSelect(
  models: LlmCatalogEntry[]
): { groupLabel: string; items: LlmCatalogEntry[] }[] {
  const map = new Map<LlmCatalogProviderKind, LlmCatalogEntry[]>();
  for (const m of models) {
    const list = map.get(m.providerKind) ?? [];
    list.push(m);
    map.set(m.providerKind, list);
  }
  const out: { groupLabel: string; items: LlmCatalogEntry[] }[] = [];
  for (const k of GROUP_ORDER) {
    const items = map.get(k);
    if (!items?.length) continue;
    const sorted = [...items].sort((a, b) =>
      a.label.toLowerCase().localeCompare(b.label.toLowerCase())
    );
    out.push({ groupLabel: GROUP_LABEL[k], items: sorted });
  }
  return out;
}
