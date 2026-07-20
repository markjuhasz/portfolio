import pLimit from 'p-limit';
import { sql } from '@/lib/db';
import { ingredientsMeetDiscoveryQuality, processedRecipeMeetsDiscoveryQuality } from '@/lib/discover/quality';
import { getExternalRecipeById } from '@/lib/recipes/external-apis';
import { transformExternalRecipes } from '@/lib/recipes/api-transformers';
import { upsertExternalRecipeFacet } from '@/lib/recipes/external-facets';
import type { ExternalRecipe } from '@/lib/types/external-recipe';
import type { ProcessedRecipeInput } from '@/lib/types/recipe';

export type ExternalFacetIngestStatus =
  | 'inserted'
  | 'updated'
  | 'dry_run'
  | 'skipped_missing_detail'
  | 'skipped_low_quality';

export type ExternalFacetIngestResult = {
  status: ExternalFacetIngestStatus;
  external: ExternalRecipe;
  processed?: ProcessedRecipeInput;
};

export async function resolveDetailedExternalRecipe(
  external: ExternalRecipe
): Promise<ExternalRecipe | null> {
  if (ingredientsMeetDiscoveryQuality(external.ingredients)) return external;
  const detailed = await getExternalRecipeById(external.provider, external.id);
  return detailed ?? null;
}

export async function transformExternalRecipeForDiscovery(
  external: ExternalRecipe
): Promise<ProcessedRecipeInput | null> {
  const processed = transformExternalRecipes([external])[0];
  if (!processed || !processedRecipeMeetsDiscoveryQuality(processed)) return null;
  return processed;
}

export async function ingestExternalFacet(
  external: ExternalRecipe,
  options: { dryRun?: boolean } = {}
): Promise<ExternalFacetIngestResult> {
  const detailed = await resolveDetailedExternalRecipe(external);
  if (!detailed) {
    return { status: 'skipped_missing_detail', external };
  }

  const processed = await transformExternalRecipeForDiscovery(detailed);
  if (!processed) {
    return { status: 'skipped_low_quality', external: detailed };
  }

  if (options.dryRun) {
    return { status: 'dry_run', external: detailed, processed };
  }

  const existing = await sql`
    SELECT 1
    FROM public.external_recipe_facets
    WHERE source = ${detailed.provider}
      AND source_id = ${String(detailed.id)}
    LIMIT 1
  `;
  await upsertExternalRecipeFacet({ external: detailed, processed });
  return {
    status: existing.length > 0 ? 'updated' : 'inserted',
    external: detailed,
    processed,
  };
}

export async function ingestExternalFacetBatch(
  externals: ExternalRecipe[],
  options: { concurrency?: number; dryRun?: boolean } = {}
): Promise<ExternalFacetIngestResult[]> {
  const limit = pLimit(Math.max(1, options.concurrency ?? 4));
  return Promise.all(
    externals.map((external) =>
      limit(() => ingestExternalFacet(external, { dryRun: options.dryRun }))
    )
  );
}
