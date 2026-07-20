const PROVIDERS = [
  'spoonacular',
  'edamam',
  'themealdb',
  'recipepuppy',
  'dummyjson',
] as const;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type ParsedExcludeIds = {
  localUuids: string[];
  facetKeys: string[];
};

/** Max IDs accepted per request to keep queries bounded. */
export const EXCLUDE_IDS_MAX = 150;

export function parseExternalRecipeCompositeId(
  full: string
): { source: string; sourceId: string } | null {
  if (!full.startsWith('external-')) return null;
  const rest = full.slice('external-'.length);
  for (const p of PROVIDERS) {
    const prefix = `${p}-`;
    if (rest.startsWith(prefix)) {
      return { source: p, sourceId: rest.slice(prefix.length) };
    }
  }
  return null;
}

/**
 * Split comma-separated recipe ids into local UUIDs and facet composite keys
 * (`source:source_id`) for SQL exclusion.
 */
export function rawExcludeIdList(raw: string | null | undefined): string[] {
  if (!raw?.trim()) return [];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, EXCLUDE_IDS_MAX);
}

export function parseExcludeIdsParam(raw: string | null | undefined): ParsedExcludeIds {
  if (!raw?.trim()) return { localUuids: [], facetKeys: [] };
  const parts = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const seenLocal = new Set<string>();
  const seenFacet = new Set<string>();
  const localUuids: string[] = [];
  const facetKeys: string[] = [];
  let n = 0;
  for (const id of parts) {
    if (n >= EXCLUDE_IDS_MAX) break;
    if (UUID_RE.test(id)) {
      if (!seenLocal.has(id)) {
        seenLocal.add(id);
        localUuids.push(id);
        n++;
      }
      continue;
    }
    const ext = parseExternalRecipeCompositeId(id);
    if (ext) {
      const key = `${ext.source}:${ext.sourceId}`;
      if (!seenFacet.has(key)) {
        seenFacet.add(key);
        facetKeys.push(key);
        n++;
      }
    }
  }
  return { localUuids, facetKeys };
}
