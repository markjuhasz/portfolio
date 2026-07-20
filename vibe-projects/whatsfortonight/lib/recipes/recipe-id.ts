const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const PROVIDERS = [
  'spoonacular',
  'edamam',
  'themealdb',
  'recipepuppy',
  'dummyjson',
  'apininjas',
] as const;

export type ExternalProvider = (typeof PROVIDERS)[number];

export function isDatabaseRecipeId(id: string): boolean {
  return UUID_RE.test(id);
}

/**
 * Parses `external-{provider}-{providerRecipeId}` where providerRecipeId may contain dashes.
 */
export function parseExternalCompositeId(
  id: string
): { provider: ExternalProvider; recipeId: string } | null {
  if (!id.startsWith('external-')) return null;
  const rest = id.slice('external-'.length);
  for (const p of PROVIDERS) {
    const prefix = `${p}-`;
    if (rest.startsWith(prefix)) {
      const recipeId = rest.slice(prefix.length);
      if (recipeId.length > 0) {
        return { provider: p, recipeId };
      }
    }
  }
  return null;
}
