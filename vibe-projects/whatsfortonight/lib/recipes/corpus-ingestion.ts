import { randomUUID } from 'node:crypto';
import pLimit from 'p-limit';
import { sql } from '@/lib/db';
import { processedRecipeMeetsDiscoveryQuality } from '@/lib/discover/quality';
import { enrichRecipeWithApiNinjasNutrition } from '@/lib/nutrition/recipe-enrichment';
import { transformExternalRecipe } from '@/lib/recipes/api-transformers';
import {
  apiNinjasClient,
  dummyJsonClient,
  edamamClient,
  getExternalRecipeById,
  recipePuppyClient,
  spoonacularClient,
  themealdbClient,
} from '@/lib/recipes/external-apis';
import { upsertExternalRecipeFacet } from '@/lib/recipes/external-facets';
import { processedRecipeInputSchema } from '@/lib/schemas/processed-recipe-input';
import type { ExternalRecipe, RecipeProvider, SearchOptions } from '@/lib/types/external-recipe';
import type { ProcessedRecipeInput } from '@/lib/types/recipe';

export const DEFAULT_CORPUS_PROVIDER_ORDER: RecipeProvider[] = [
  'apininjas',
  'spoonacular',
  'edamam',
  'themealdb',
  'dummyjson',
];

export const DEFAULT_CORPUS_QUERY_SEEDS = [
  'chicken dinner',
  'beef dinner',
  'pork dinner',
  'turkey dinner',
  'high protein dinner',
  'vegetarian dinner',
  'vegan dinner',
  'pasta',
  'soup',
  'salad',
  'rice bowl',
  'noodle bowl',
  'stir fry',
  'curry',
  'casserole',
  'tray bake',
  'sheet pan dinner',
  'sandwich',
  'wrap',
  'tacos',
  'burger',
  'pizza',
  'fish dinner',
  'seafood dinner',
  'mexican dinner',
  'italian dinner',
  'asian dinner',
  'indian dinner',
  'thai dinner',
  'japanese dinner',
  'korean dinner',
  'chinese dinner',
  'mediterranean dinner',
  'middle eastern dinner',
  'greek dinner',
  'spanish dinner',
  'french dinner',
  'hungarian dinner',
  'budget dinner',
  'quick dinner',
  'healthy dinner',
  'family dinner',
  'one pot dinner',
  'breakfast',
  'brunch',
  'lunch',
  'dessert',
  'cake',
  'cookies',
  'smoothie',
  'snack',
];

export type CorpusIngestionStatus =
  | 'pending'
  | 'duplicate'
  | 'fetched'
  | 'inserted'
  | 'skipped'
  | 'failed'
  | 'dry_run';

export type CorpusIngestionOptions = {
  runId?: string;
  limit: number;
  provider?: RecipeProvider;
  providers?: RecipeProvider[];
  query?: string;
  queries?: string[];
  pageSize: number;
  concurrency: number;
  maxPagesPerQuery: number;
  dryRun: boolean;
  resume: boolean;
  enrichNutrition: boolean;
};

export type CorpusIngestionSummary = {
  discovered: number;
  inserted: number;
  duplicate: number;
  skipped: number;
  failed: number;
  dryRun: number;
};

export type CorpusProgressEvent = {
  runId: string;
  provider: RecipeProvider;
  query: string;
  offset: number;
  processed: number;
  target: number;
  batchSize: number;
  summary: CorpusIngestionSummary;
};

export type RecipeInsertPayload = {
  title: string;
  description: string | null;
  imageUrl: string | null;
  sourceUrl: string | null;
  baseServings: number;
  prepTime: number;
  cookTime: number;
  difficulty: 'easy' | 'medium' | 'hard';
  cuisine: string | null;
  category: string | null;
  recipeDataJson: string;
  sourceProvider: RecipeProvider;
  sourceId: string;
};

type ExistingDuplicate =
  | { duplicate: false }
  | {
      duplicate: true;
      reason: 'recipes_source' | 'recipes_url' | 'recipes_title';
      recipeId?: string;
      title?: string;
    };

type CandidateDedupe = {
  providerKey: string;
  sourceUrlKey: string | null;
  titleKey: string;
};

type ProcessCandidateResult = {
  status: CorpusIngestionStatus;
  inserted?: boolean;
};

type KnownDuplicate = {
  external: ExternalRecipe;
  recipeId?: string;
  reason: 'recipes_source' | 'recipes_url' | 'recipes_title';
  title?: string;
};

export function normalizeDedupeText(value: string | null | undefined): string {
  return (value ?? '')
    .toLowerCase()
    .replace(/https?:\/\/(www\.)?/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export function buildCandidateDedupe(external: ExternalRecipe): CandidateDedupe {
  const providerKey = `${external.provider}:${String(external.id).trim()}`;
  const sourceUrlKey = external.sourceUrl ? normalizeDedupeText(external.sourceUrl) : null;
  const titleKey = normalizeDedupeText(external.title);
  return {
    providerKey,
    sourceUrlKey,
    titleKey,
  };
}

export function hasMeaningfulInstructions(processed: ProcessedRecipeInput): boolean {
  const steps = processed.instructions?.detailed ?? [];
  if (steps.length === 0) return false;
  return steps.some((step) => {
    const text = normalizeDedupeText(step.text);
    return (
      text.length >= 12 &&
      !text.includes('follow the recipe instructions from the source')
    );
  });
}

export function normalizeProcessedRecipe(
  processed: ProcessedRecipeInput
): ProcessedRecipeInput {
  return {
    ...processed,
    title: processed.title.trim(),
    description: processed.description ?? '',
    baseServings: Math.max(1, Math.round(processed.baseServings || 4)),
    prepTime: Math.max(1, Math.round(processed.prepTime || 1)),
    cookTime: Math.max(1, Math.round(processed.cookTime || 1)),
    cuisine: processed.cuisine ?? '',
    category: processed.category ?? '',
  };
}

export function isTerminalIngestionStatus(status: CorpusIngestionStatus): boolean {
  return ['inserted', 'duplicate', 'skipped', 'dry_run'].includes(status);
}

export function buildRecipeInsertPayload(
  external: ExternalRecipe,
  processed: ProcessedRecipeInput
): RecipeInsertPayload {
  return {
    title: processed.title,
    description: processed.description || null,
    imageUrl: external.image || null,
    sourceUrl: external.sourceUrl || null,
    baseServings: processed.baseServings,
    prepTime: processed.prepTime,
    cookTime: processed.cookTime,
    difficulty: processed.difficulty,
    cuisine: processed.cuisine || null,
    category: processed.category || null,
    recipeDataJson: JSON.stringify({
      ingredients: processed.ingredients,
      instructions: processed.instructions,
      nutrition: processed.nutrition,
    }),
    sourceProvider: external.provider,
    sourceId: String(external.id),
  };
}

function targetReached(summary: CorpusIngestionSummary, options: CorpusIngestionOptions): boolean {
  return options.dryRun ? summary.dryRun >= options.limit : summary.inserted >= options.limit;
}

function remainingCapacity(
  summary: CorpusIngestionSummary,
  options: CorpusIngestionOptions
): number {
  const completed = options.dryRun ? summary.dryRun : summary.inserted;
  return Math.max(0, options.limit - completed);
}

function clientForProvider(provider: RecipeProvider) {
  switch (provider) {
    case 'spoonacular':
      return spoonacularClient;
    case 'edamam':
      return edamamClient;
    case 'themealdb':
      return themealdbClient;
    case 'recipepuppy':
      return recipePuppyClient;
    case 'dummyjson':
      return dummyJsonClient;
    case 'apininjas':
      return apiNinjasClient;
  }
}

async function searchBatch(
  provider: RecipeProvider,
  query: string,
  offset: number,
  options: CorpusIngestionOptions,
  pageSize: number = options.pageSize
): Promise<ExternalRecipe[]> {
  const searchOptions: SearchOptions = {
    query,
    maxResults: pageSize,
    offset,
  };
  return clientForProvider(provider).searchRecipes(searchOptions);
}

async function ensureRun(options: CorpusIngestionOptions): Promise<string> {
  const runId = options.runId ?? randomUUID();
  const optionJson = JSON.stringify({
    provider: options.provider ?? null,
    providers: options.providers ?? null,
    query: options.query ?? null,
    queries: options.queries ?? null,
    pageSize: options.pageSize,
    concurrency: options.concurrency,
    maxPagesPerQuery: options.maxPagesPerQuery,
    enrichNutrition: options.enrichNutrition,
  });

  await sql`
    INSERT INTO public.recipe_ingestion_runs (
      id,
      status,
      target_count,
      dry_run,
      provider,
      options,
      updated_at
    )
    VALUES (
      ${runId}::uuid,
      'running',
      ${options.limit},
      ${options.dryRun},
      ${options.provider ?? null},
      ${optionJson}::jsonb,
      NOW()
    )
    ON CONFLICT (id) DO UPDATE SET
      status = 'running',
      target_count = EXCLUDED.target_count,
      dry_run = EXCLUDED.dry_run,
      provider = EXCLUDED.provider,
      options = EXCLUDED.options,
      updated_at = NOW(),
      finished_at = NULL
  `;

  return runId;
}

async function refreshRunCounts(runId: string): Promise<CorpusIngestionSummary> {
  const rows = await sql`
    WITH counts AS (
      SELECT
        COUNT(*)::int AS discovered,
        COUNT(*) FILTER (WHERE status = 'inserted')::int AS inserted,
        COUNT(*) FILTER (WHERE status = 'duplicate')::int AS duplicate,
        COUNT(*) FILTER (WHERE status = 'skipped')::int AS skipped,
        COUNT(*) FILTER (WHERE status = 'failed')::int AS failed,
        COUNT(*) FILTER (WHERE status = 'dry_run')::int AS dry_run
      FROM public.recipe_ingestion_items
      WHERE run_id = ${runId}::uuid
    )
    UPDATE public.recipe_ingestion_runs r
    SET
      discovered_count = counts.discovered,
      inserted_count = counts.inserted,
      duplicate_count = counts.duplicate,
      skipped_count = counts.skipped,
      failed_count = counts.failed,
      updated_at = NOW()
    FROM counts
    WHERE r.id = ${runId}::uuid
    RETURNING
      counts.discovered,
      counts.inserted,
      counts.duplicate,
      counts.skipped,
      counts.failed,
      counts.dry_run
  `;
  const row = (rows[0] ?? {}) as Partial<Record<keyof CorpusIngestionSummary, number>> & {
    dry_run?: number;
  };
  return {
    discovered: Number(row.discovered ?? 0),
    inserted: Number(row.inserted ?? 0),
    duplicate: Number(row.duplicate ?? 0),
    skipped: Number(row.skipped ?? 0),
    failed: Number(row.failed ?? 0),
    dryRun: Number(row.dry_run ?? 0),
  };
}

async function updateRunCursor(runId: string, query: string, offset: number): Promise<void> {
  await sql`
    UPDATE public.recipe_ingestion_runs
    SET current_query = ${query},
      current_offset = ${offset},
      updated_at = NOW()
    WHERE id = ${runId}::uuid
  `;
}

async function finishRun(
  runId: string,
  status: 'completed' | 'failed',
  lastError?: string
): Promise<void> {
  await sql`
    UPDATE public.recipe_ingestion_runs
    SET status = ${status},
      last_error = ${lastError ?? null},
      updated_at = NOW(),
      finished_at = NOW()
    WHERE id = ${runId}::uuid
  `;
}

async function recordCandidate(
  runId: string,
  external: ExternalRecipe,
  dedupe: CandidateDedupe
): Promise<CorpusIngestionStatus> {
  const rawCandidate = JSON.stringify(external);
  const rows = await sql`
    INSERT INTO public.recipe_ingestion_items (
      run_id,
      source,
      source_id,
      status,
      title,
      source_url,
      image_url,
      dedupe_key,
      raw_candidate,
      updated_at
    )
    VALUES (
      ${runId}::uuid,
      ${external.provider},
      ${String(external.id)},
      'pending',
      ${external.title},
      ${external.sourceUrl ?? null},
      ${external.image ?? null},
      ${dedupe.providerKey},
      ${rawCandidate}::jsonb,
      NOW()
    )
    ON CONFLICT (run_id, source, source_id) DO UPDATE SET
      title = EXCLUDED.title,
      source_url = EXCLUDED.source_url,
      image_url = EXCLUDED.image_url,
      dedupe_key = EXCLUDED.dedupe_key,
      raw_candidate = EXCLUDED.raw_candidate,
      updated_at = NOW()
    RETURNING status
  `;
  return String((rows[0] as { status?: string })?.status ?? 'pending') as CorpusIngestionStatus;
}

async function markItem(
  runId: string,
  external: ExternalRecipe,
  status: CorpusIngestionStatus,
  options: {
    recipeId?: string;
    errorCode?: string;
    errorMessage?: string;
    rawDetail?: ExternalRecipe;
  } = {}
): Promise<void> {
  await sql`
    UPDATE public.recipe_ingestion_items
    SET status = ${status},
      recipe_id = ${options.recipeId ? `${options.recipeId}` : null}::uuid,
      attempts = attempts + 1,
      error_code = ${options.errorCode ?? null},
      error_message = ${options.errorMessage ?? null},
      raw_detail = ${options.rawDetail ? JSON.stringify(options.rawDetail) : null}::jsonb,
      updated_at = NOW(),
      finished_at = CASE
        WHEN ${status} IN ('inserted', 'duplicate', 'skipped', 'failed', 'dry_run') THEN NOW()
        ELSE finished_at
      END
    WHERE run_id = ${runId}::uuid
      AND source = ${external.provider}
      AND source_id = ${String(external.id)}
  `;
}

async function splitKnownDuplicates(
  candidates: ExternalRecipe[]
): Promise<{ fresh: ExternalRecipe[]; duplicates: KnownDuplicate[] }> {
  if (candidates.length === 0) return { fresh: [], duplicates: [] };

  const sourceKeys = candidates.map(
    (external) => `${external.provider}:${String(external.id)}`
  );
  const sourceUrls = candidates
    .map((external) => external.sourceUrl)
    .filter((value): value is string => Boolean(value));
  const titleKeys = candidates
    .map((external) => normalizeDedupeText(external.title))
    .filter(Boolean);

  const sourceRows = sourceKeys.length
    ? await sql`
        SELECT source_provider || ':' || source_id AS key, id, title
        FROM public.recipes
        WHERE source_id IS NOT NULL
          AND source_provider || ':' || source_id = ANY(${sourceKeys}::text[])
      `
    : [];
  const urlRows = sourceUrls.length
    ? await sql`
        SELECT source_url, id, title
        FROM public.recipes
        WHERE source_url = ANY(${sourceUrls}::text[])
      `
    : [];
  const titleRows = titleKeys.length
    ? await sql`
        SELECT btrim(lower(regexp_replace(title, '[^a-zA-Z0-9]+', ' ', 'g'))) AS title_key,
          id,
          title
        FROM public.recipes
        WHERE btrim(lower(regexp_replace(title, '[^a-zA-Z0-9]+', ' ', 'g'))) = ANY(${titleKeys}::text[])
      `
    : [];

  const bySource = new Map(
    sourceRows.map((row) => [
      String((row as { key: string }).key),
      row as { id: string; title: string },
    ])
  );
  const byUrl = new Map(
    urlRows.map((row) => [
      String((row as { source_url: string }).source_url),
      row as { id: string; title: string },
    ])
  );
  const byTitle = new Map(
    titleRows.map((row) => [
      String((row as { title_key: string }).title_key),
      row as { id: string; title: string },
    ])
  );

  const fresh: ExternalRecipe[] = [];
  const duplicates: KnownDuplicate[] = [];

  for (const external of candidates) {
    const sourceKey = `${external.provider}:${String(external.id)}`;
    const sourceMatch = bySource.get(sourceKey);
    if (sourceMatch) {
      duplicates.push({
        external,
        recipeId: sourceMatch.id,
        reason: 'recipes_source',
        title: sourceMatch.title,
      });
      continue;
    }

    const urlMatch = external.sourceUrl ? byUrl.get(external.sourceUrl) : undefined;
    if (urlMatch) {
      duplicates.push({
        external,
        recipeId: urlMatch.id,
        reason: 'recipes_url',
        title: urlMatch.title,
      });
      continue;
    }

    const titleMatch = byTitle.get(normalizeDedupeText(external.title));
    if (titleMatch) {
      duplicates.push({
        external,
        recipeId: titleMatch.id,
        reason: 'recipes_title',
        title: titleMatch.title,
      });
      continue;
    }

    fresh.push(external);
  }

  return { fresh, duplicates };
}

async function markKnownDuplicate(runId: string, duplicate: KnownDuplicate): Promise<void> {
  const dedupe = buildCandidateDedupe(duplicate.external);
  await recordCandidate(runId, duplicate.external, dedupe);
  await markItem(runId, duplicate.external, 'duplicate', {
    recipeId: duplicate.recipeId,
    errorCode: duplicate.reason,
    errorMessage: duplicate.title
      ? `Duplicate of existing recipe: ${duplicate.title}`
      : 'Duplicate external recipe',
  });
}

async function findExistingDuplicate(external: ExternalRecipe): Promise<ExistingDuplicate> {
  const dedupe = buildCandidateDedupe(external);
  const providerRows = await sql`
    SELECT id, title
    FROM public.recipes
    WHERE source_provider = ${external.provider}
      AND source_id = ${String(external.id)}
    LIMIT 1
  `;
  if (providerRows.length > 0) {
    const row = providerRows[0] as { id: string; title: string };
    return {
      duplicate: true,
      reason: 'recipes_source',
      recipeId: row.id,
      title: row.title,
    };
  }

  if (external.sourceUrl) {
    const urlRows = await sql`
      SELECT id, title
      FROM public.recipes
      WHERE source_url = ${external.sourceUrl}
      LIMIT 1
    `;
    if (urlRows.length > 0) {
      const row = urlRows[0] as { id: string; title: string };
      return {
        duplicate: true,
        reason: 'recipes_url',
        recipeId: row.id,
        title: row.title,
      };
    }
  }

  if (dedupe.titleKey) {
    const titleRows = await sql`
      SELECT id, title
      FROM public.recipes
      WHERE btrim(lower(regexp_replace(title, '[^a-zA-Z0-9]+', ' ', 'g'))) = ${dedupe.titleKey}
      LIMIT 1
    `;
    if (titleRows.length > 0) {
      const row = titleRows[0] as { id: string; title: string };
      return {
        duplicate: true,
        reason: 'recipes_title',
        recipeId: row.id,
        title: row.title,
      };
    }
  }

  return { duplicate: false };
}

async function insertGlobalRecipe(
  external: ExternalRecipe,
  processed: ProcessedRecipeInput
): Promise<string | null> {
  const payload = buildRecipeInsertPayload(external, processed);

  const rows = await sql`
    INSERT INTO public.recipes (
      user_id,
      title,
      description,
      image_url,
      source_url,
      base_servings,
      prep_time,
      cook_time,
      difficulty,
      cuisine,
      category,
      recipe_data,
      source_provider,
      source_id
    )
    VALUES (
      NULL,
      ${payload.title},
      ${payload.description},
      ${payload.imageUrl},
      ${payload.sourceUrl},
      ${payload.baseServings},
      ${payload.prepTime},
      ${payload.cookTime},
      ${payload.difficulty},
      ${payload.cuisine},
      ${payload.category},
      ${payload.recipeDataJson}::jsonb,
      ${payload.sourceProvider},
      ${payload.sourceId}
    )
    ON CONFLICT (source_provider, source_id) WHERE source_id IS NOT NULL DO NOTHING
    RETURNING id
  `;
  return rows.length > 0 ? String((rows[0] as { id: string }).id) : null;
}

async function processCandidate(
  runId: string,
  external: ExternalRecipe,
  options: CorpusIngestionOptions
): Promise<ProcessCandidateResult> {
  const dedupe = buildCandidateDedupe(external);
  const currentStatus = await recordCandidate(runId, external, dedupe);
  if (isTerminalIngestionStatus(currentStatus)) {
    return { status: currentStatus };
  }

  const existing = await findExistingDuplicate(external);
  if (existing.duplicate) {
    await markItem(runId, external, 'duplicate', {
      recipeId: existing.recipeId,
      errorCode: existing.reason,
      errorMessage: existing.title
        ? `Duplicate of existing recipe: ${existing.title}`
        : 'Duplicate external recipe',
    });
    return { status: 'duplicate' };
  }

  let detailed = external;
  if (!external.ingredients?.length || !external.instructions?.length) {
    const fetched = await getExternalRecipeById(external.provider, external.id);
    if (!fetched) {
      await markItem(runId, external, 'failed', {
        errorCode: 'missing_detail',
        errorMessage: 'Provider did not return recipe detail',
      });
      return { status: 'failed' };
    }
    detailed = fetched;
  }

  await markItem(runId, external, 'fetched', { rawDetail: detailed });

  let processed = normalizeProcessedRecipe(transformExternalRecipe(detailed));
  if (options.enrichNutrition) {
    processed = await enrichRecipeWithApiNinjasNutrition(processed, {
      persistIngredientProfiles: true,
    });
    processed = normalizeProcessedRecipe(processed);
  }

  if (!processedRecipeMeetsDiscoveryQuality(processed)) {
    await markItem(runId, external, 'skipped', {
      rawDetail: detailed,
      errorCode: 'low_quality_ingredients',
      errorMessage: 'Recipe has fewer than 3 valid ingredients',
    });
    return { status: 'skipped' };
  }

  if (!hasMeaningfulInstructions(processed)) {
    await markItem(runId, external, 'skipped', {
      rawDetail: detailed,
      errorCode: 'missing_instructions',
      errorMessage: 'Recipe has no meaningful instructions',
    });
    return { status: 'skipped' };
  }

  const parsed = processedRecipeInputSchema.safeParse(processed);
  if (!parsed.success) {
    await markItem(runId, external, 'skipped', {
      rawDetail: detailed,
      errorCode: 'validation_failed',
      errorMessage: parsed.error.issues
        .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
        .join('; '),
    });
    return { status: 'skipped' };
  }

  if (options.dryRun) {
    await markItem(runId, external, 'dry_run', { rawDetail: detailed });
    return { status: 'dry_run' };
  }

  await upsertExternalRecipeFacet({ external: detailed, processed: parsed.data });
  const recipeId = await insertGlobalRecipe(detailed, parsed.data);
  if (!recipeId) {
    await markItem(runId, external, 'duplicate', {
      rawDetail: detailed,
      errorCode: 'insert_conflict',
      errorMessage: 'Recipe already existed by source provider/id at insert time',
    });
    return { status: 'duplicate' };
  }

  await markItem(runId, external, 'inserted', {
    recipeId,
    rawDetail: detailed,
  });
  return { status: 'inserted', inserted: true };
}

export async function runRecipeCorpusIngestion(
  options: CorpusIngestionOptions,
  onProgress?: (event: CorpusProgressEvent) => void
): Promise<{ runId: string; summary: CorpusIngestionSummary }> {
  const runId = await ensureRun(options);
  const providers =
    options.providers?.length
      ? options.providers
      : options.provider
        ? [options.provider]
        : DEFAULT_CORPUS_PROVIDER_ORDER;
  const queries = options.queries?.length
    ? options.queries
    : options.query
      ? [options.query]
      : DEFAULT_CORPUS_QUERY_SEEDS;
  const seenThisProcess = new Set<string>();
  let summary = await refreshRunCounts(runId);

  try {
    for (const provider of providers) {
      for (const query of queries) {
        let offset = options.resume ? await loadResumeOffset(runId, query) : 0;
        let pagesFetched = 0;
        while (!targetReached(summary, options) && pagesFetched < options.maxPagesPerQuery) {
          await updateRunCursor(runId, query, offset);
          const pageSize = Math.min(options.pageSize, remainingCapacity(summary, options));
          const batch = await searchBatch(provider, query, offset, options, pageSize);
          pagesFetched++;

          const unseen = batch.filter((recipe) => {
            const key = buildCandidateDedupe(recipe).providerKey;
            if (seenThisProcess.has(key)) return false;
            seenThisProcess.add(key);
            return true;
          });

          const { fresh, duplicates } = await splitKnownDuplicates(unseen);
          await Promise.all(duplicates.map((duplicate) => markKnownDuplicate(runId, duplicate)));

          if (fresh.length > 0) {
            const limit = pLimit(options.concurrency);
            await Promise.all(
              fresh.map((external) =>
                limit(async () => {
                  try {
                    await processCandidate(runId, external, options);
                  } catch (error) {
                    await recordCandidate(runId, external, buildCandidateDedupe(external));
                    await markItem(runId, external, 'failed', {
                      errorCode: 'unhandled_error',
                      errorMessage: error instanceof Error ? error.message : 'Unknown error',
                    });
                  }
                })
              )
            );
          }

          offset += batch.length;
          summary = await refreshRunCounts(runId);
          onProgress?.({
            runId,
            provider,
            query,
            offset,
            processed: summary.discovered,
            target: options.limit,
            batchSize: unseen.length,
            summary,
          });

          if (batch.length < pageSize) break;
        }
        if (targetReached(summary, options)) break;
      }
      if (targetReached(summary, options)) break;
    }

    await finishRun(runId, 'completed');
    summary = await refreshRunCounts(runId);
    return { runId, summary };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown ingestion error';
    await finishRun(runId, 'failed', message);
    throw error;
  }
}

async function loadResumeOffset(runId: string, query: string): Promise<number> {
  const rows = await sql`
    SELECT current_query, current_offset
    FROM public.recipe_ingestion_runs
    WHERE id = ${runId}::uuid
    LIMIT 1
  `;
  const row = rows[0] as { current_query?: string | null; current_offset?: number } | undefined;
  if (!row || row.current_query !== query) return 0;
  return Math.max(0, Number(row.current_offset ?? 0));
}

