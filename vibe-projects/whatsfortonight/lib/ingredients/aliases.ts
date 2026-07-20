/**
 * EN/HU alias lookup for public.ingredients (backed by public.ingredient_aliases).
 *
 * Used by the recipe → shopping list pipeline:
 *  - resolveIngredientIdByName: also matches when the name hits an alias row.
 *  - huRetailNameLikePatterns: extends LIKE patterns with every known alias
 *    so retailer_catalog_products / store_products lexical search covers HU wording.
 *
 * Both calls are cached per-process (Map) to avoid a round-trip per shopping line.
 */

import { sql } from '@/lib/db';

type AliasRow = { ingredient_id: string; alias: string; locale: string };

const aliasesByIngredient = new Map<string, string[]>();
const ingredientIdByAlias = new Map<string, string>();
let loadPromise: Promise<void> | null = null;

async function loadAll(): Promise<void> {
  if (loadPromise) return loadPromise;
  loadPromise = (async () => {
    try {
      const rows = (await sql`
        SELECT ingredient_id, alias, locale FROM public.ingredient_aliases
      `) as AliasRow[];
      for (const r of rows) {
        const id = String(r.ingredient_id);
        const alias = String(r.alias).trim();
        if (!alias) continue;
        const list = aliasesByIngredient.get(id);
        if (list) list.push(alias);
        else aliasesByIngredient.set(id, [alias]);
        const key = alias.toLowerCase();
        if (!ingredientIdByAlias.has(key)) ingredientIdByAlias.set(key, id);
      }
    } catch (err) {
      /* Table may be missing before migration 027 is applied; degrade silently. */
      if (process.env.NODE_ENV !== 'production') {
        console.warn('[ingredient-aliases] load failed, continuing without aliases', err);
      }
    }
  })();
  return loadPromise;
}

/** Reset caches (tests). */
export function __resetIngredientAliasCache(): void {
  aliasesByIngredient.clear();
  ingredientIdByAlias.clear();
  loadPromise = null;
}

/** All alias strings for an ingredient id (empty array if unknown). */
export async function getAliasesForIngredient(
  ingredientId: string | null | undefined
): Promise<string[]> {
  if (!ingredientId) return [];
  await loadAll();
  const list = aliasesByIngredient.get(String(ingredientId));
  return list ? list.slice() : [];
}

/** Best ingredient id for a raw EN/HU name via alias lookup; null if no alias matches. */
export async function findIngredientIdByNameOrAlias(
  name: string
): Promise<string | null> {
  const trimmed = name.trim().toLowerCase();
  if (!trimmed) return null;
  await loadAll();
  return ingredientIdByAlias.get(trimmed) ?? null;
}
