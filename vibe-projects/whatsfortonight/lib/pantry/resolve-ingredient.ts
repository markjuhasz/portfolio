import { sql } from '@/lib/db';
import { findIngredientIdByNameOrAlias } from '@/lib/ingredients/aliases';

/**
 * Find best matching ingredient id for a free-text name.
 *  1. exact (case-insensitive) match on public.ingredients.name
 *  2. exact match in public.ingredient_aliases (EN/HU synonyms, migration 027)
 *  3. ilike contains fallback
 */
export async function resolveIngredientIdByName(
  name: string
): Promise<string | null> {
  const trimmed = name.trim();
  if (!trimmed) return null;

  const exact = await sql`
    SELECT id FROM public.ingredients
    WHERE lower(name) = lower(${trimmed})
    LIMIT 1
  `;
  if (exact[0]) return String((exact[0] as { id: string }).id);

  const byAlias = await findIngredientIdByNameOrAlias(trimmed);
  if (byAlias) return byAlias;

  const fuzzy = await sql`
    SELECT id FROM public.ingredients
    WHERE lower(name) LIKE lower(${`%${trimmed}%`})
       OR lower(${trimmed}) LIKE '%' || lower(name) || '%'
    ORDER BY length(name) ASC
    LIMIT 1
  `;
  if (fuzzy[0]) return String((fuzzy[0] as { id: string }).id);

  return null;
}
