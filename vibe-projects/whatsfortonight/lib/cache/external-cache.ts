import { sql } from '@/lib/db';
import { isPostgresUndefinedTable } from '@/lib/pg-errors';

const DAY_MS = 86_400_000;

export function ttlDays(days: number): Date {
  return new Date(Date.now() + days * DAY_MS);
}

export async function getRecipeCacheRow(
  source: string,
  cacheKind: string,
  externalKey: string
): Promise<{ raw_json: unknown; normalized_json: unknown } | null> {
  try {
    const rows = await sql`
      SELECT raw_json, normalized_json
      FROM public.external_recipe_cache
      WHERE source = ${source}
        AND cache_kind = ${cacheKind}
        AND external_key = ${externalKey}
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
        'external_recipe_cache missing; apply supabase/migrations/011_external_api_cache.sql'
      );
      return null;
    }
    throw e;
  }
}

export async function setRecipeCache(
  source: string,
  cacheKind: string,
  externalKey: string,
  rawJson: unknown,
  normalizedJson: unknown | null,
  expiresAt: Date
): Promise<void> {
  try {
    await sql`
      INSERT INTO public.external_recipe_cache (
        source, cache_kind, external_key, raw_json, normalized_json, expires_at
      )
      VALUES (
        ${source},
        ${cacheKind},
        ${externalKey},
        ${JSON.stringify(rawJson)}::jsonb,
        ${normalizedJson == null ? null : JSON.stringify(normalizedJson)}::jsonb,
        ${expiresAt.toISOString()}::timestamptz
      )
      ON CONFLICT (source, cache_kind, external_key) DO UPDATE SET
        raw_json = EXCLUDED.raw_json,
        normalized_json = EXCLUDED.normalized_json,
        fetched_at = NOW(),
        expires_at = EXCLUDED.expires_at
    `;
  } catch (e) {
    if (isPostgresUndefinedTable(e)) {
      console.warn(
        'external_recipe_cache missing; apply supabase/migrations/011_external_api_cache.sql'
      );
      return;
    }
    throw e;
  }
}

export async function getProductCacheRow(
  source: string,
  externalKey: string
): Promise<{ raw_json: unknown; normalized_json: unknown } | null> {
  try {
    const rows = await sql`
      SELECT raw_json, normalized_json
      FROM public.external_product_cache
      WHERE source = ${source}
        AND external_key = ${externalKey}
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
        'external_product_cache missing; apply supabase/migrations/011_external_api_cache.sql'
      );
      return null;
    }
    throw e;
  }
}

export async function setProductCache(
  source: string,
  externalKey: string,
  rawJson: unknown,
  normalizedJson: unknown | null,
  expiresAt: Date
): Promise<void> {
  await sql`
    INSERT INTO public.external_product_cache (
      source, external_key, raw_json, normalized_json, expires_at
    )
    VALUES (
      ${source},
      ${externalKey},
      ${JSON.stringify(rawJson)}::jsonb,
      ${normalizedJson == null ? null : JSON.stringify(normalizedJson)}::jsonb,
      ${expiresAt.toISOString()}::timestamptz
    )
    ON CONFLICT (source, external_key) DO UPDATE SET
      raw_json = EXCLUDED.raw_json,
      normalized_json = EXCLUDED.normalized_json,
      fetched_at = NOW(),
      expires_at = EXCLUDED.expires_at
  `;
}

export async function logApiRequest(input: {
  provider: string;
  endpoint: string;
  method?: string;
  statusCode?: number | null;
  durationMs?: number | null;
  errorMessage?: string | null;
  meta?: Record<string, unknown>;
}): Promise<void> {
  try {
    await sql`
      INSERT INTO public.api_request_log (
        provider, endpoint, method, status_code, duration_ms, error_message, meta
      )
      VALUES (
        ${input.provider},
        ${input.endpoint},
        ${input.method ?? 'GET'},
        ${input.statusCode ?? null},
        ${input.durationMs ?? null},
        ${input.errorMessage ?? null},
        ${JSON.stringify(input.meta ?? {})}::jsonb
      )
    `;
  } catch (e) {
    console.warn('api_request_log insert failed (table missing?):', e);
  }
}
