import type { LlmCatalogEntry } from "@ai/llm-model-catalog";
import {
  groupLlmCatalogModelsForSelect,
  normalizeModelPickerEntries
} from "@web/lib/llm-catalog-select-groups";

type PickerModel = {
  id: string;
  label: string;
  providerKind?: LlmCatalogEntry["providerKind"];
  recommended?: boolean;
};

export function LlmModelSelectOptions({ models }: { models: PickerModel[] }) {
  const entries = normalizeModelPickerEntries(models);
  const groups = groupLlmCatalogModelsForSelect(entries);
  return (
    <>
      {groups.map(g => (
        <optgroup key={g.groupLabel} label={g.groupLabel}>
          {g.items.map(m => (
            <option key={m.id} value={m.id}>
              {m.recommended ? `${m.label} · Recommended` : m.label}
            </option>
          ))}
        </optgroup>
      ))}
    </>
  );
}
