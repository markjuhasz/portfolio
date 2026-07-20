import { sql } from '@/lib/db';
import { isPostgresUndefinedTable } from '@/lib/pg-errors';

const DAY_MS = 86_400_000;

export function ttlDays(days: number): Date {
  return new Date(Date.now() + days * DAY_MS);
}

export async function getNutritionCacheRow(
  source: string,
  cacheKind: string,
  cacheKey: string
): Promise<{ raw_json: unknown; normalized_json: unknown } | null> {
  try {
    const rows = await sql`
      SELECT raw_json, normalized_json
      FROM public.external_nutrition_cache
      WHERE source = ${source}
        AND cache_kind = ${cacheKind}
        AND cache_key = ${cacheKey}
        AND expires_at > NOW()
      LIMIT 1
    `;
    const row = rows[0] as
      | { raw_json: unknown; normalized_json: unknown }
      | undefined;
    return row ?? null;
  } catch (e) {
    if (isPostgresUndefinedTable(e)) {
      console.warn(
        'external_nutrition_cache missing; apply supabase/migrations/031_api_ninjas_nutrition_enrichment.sql'
      );
      return null;
    }
    throw e;
  }
}

export async function setNutritionCache(
  source: string,
  cacheKind: string,
  cacheKey: string,
  rawJson: unknown,
  normalizedJson: unknown | null,
  expiresAt: Date,
  meta?: {
    queryText?: string | null;
    quantityText?: string | null;
  }
): Promise<void> {
  try {
    await sql`
      INSERT INTO public.external_nutrition_cache (
        source,
        cache_kind,
        cache_key,
        query_text,
        quantity_text,
        raw_json,
        normalized_json,
        expires_at
      )
      VALUES (
        ${source},
        ${cacheKind},
        ${cacheKey},
        ${meta?.queryText ?? null},
        ${meta?.quantityText ?? null},
        ${JSON.stringify(rawJson)}::jsonb,
        ${normalizedJson == null ? null : JSON.stringify(normalizedJson)}::jsonb,
        ${expiresAt.toISOString()}::timestamptz
      )
      ON CONFLICT (source, cache_kind, cache_key) DO UPDATE SET
        query_text = EXCLUDED.query_text,
        quantity_text = EXCLUDED.quantity_text,
        raw_json = EXCLUDED.raw_json,
        normalized_json = EXCLUDED.normalized_json,
        fetched_at = NOW(),
        expires_at = EXCLUDED.expires_at
    `;
  } catch (e) {
    if (isPostgresUndefinedTable(e)) {
      console.warn(
        'external_nutrition_cache missing; apply supabase/migrations/031_api_ninjas_nutrition_enrichment.sql'
      );
      return;
    }
    throw e;
  }
}
