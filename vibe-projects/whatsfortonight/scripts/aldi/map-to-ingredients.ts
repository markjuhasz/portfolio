/**
 * Map retailer_catalog_products → public.ingredients.
 *
 * Default: Latin token overlap (fails HU vs EN).
 * With --embeddings: Cloudflare embeddings + hybrid (cosine + word overlap). Product side uses
 * Hungarian title + English gloss (common retail terms) + English storefront breadcrumbs
 * (data/retailer-breadcrumb-en.tsv) so HU SKUs align with English ingredient names across all categories.
 * Rule-based grocery_kind on name/category/breadcrumbs (non_food excluded from map + shopping).
 * Hybrid hits are post-filtered (see retailer-map-match-filters.ts) to drop obvious tofu→dairy / lettuce→fat mismatches.
 * For stubborn SKUs, use batched LLM: `npm run aldi:llm-ingredient-map` (GROQ_API_KEY).
 * Needs CLOUDFLARE_* env. Apply migration 021 (grocery_kind columns) before running.
 */

import '../load-env';
import { pathToFileURL } from 'url';
import { createNeonSql } from '../../lib/db/neon';
import {
  DEFAULT_CLOUDFLARE_EMBEDDING_MODEL,
  cosineSimilarity,
  embedTextsCloudflare,
} from '../../lib/ingestion/cloudflare-embeddings';
import { classifyRetailerGroceryKind } from '../../lib/ingestion/retailer-grocery-classify';
import { topKIngredientHybrid } from '../../lib/ingestion/retailer-ingredient-hybrid';
import { matchTextForRetailerIngredientMapping } from '../../lib/ingestion/retailer-product-match-text';
import { filterHybridIngredientCandidates } from '../../lib/ingestion/retailer-map-match-filters';
import { parseAldiCli, aldiCliHelp, type AldiCliFlags } from './cli';
import { SOURCE_STORE_CHAIN } from './constants';

type IngRow = { id: string; name: string; category: string };

type ProductRow = {
  id: string;
  name: string;
  brand: string | null;
  category: string | null;
  ingredients_text: string | null;
  breadcrumbs_json: unknown;
  en_name: string | null;
};

type ProductMapRow = {
  id: string;
  name: string;
  category: string | null;
  breadcrumbs_json: unknown;
  en_name: string | null;
};

function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/gi, ' ')
    .trim();
}

function scoreName(productName: string, ingName: string): number {
  const a = normalize(productName);
  const b = normalize(ingName);
  if (a === b) return 1;
  if (a.includes(b) || b.includes(a)) return 0.92;
  const ta = new Set(a.split(/\s+/).filter((x) => x.length > 2));
  const tb = new Set(b.split(/\s+/).filter((x) => x.length > 2));
  let inter = 0;
  for (const x of ta) if (tb.has(x)) inter += 1;
  const union = ta.size + tb.size - inter;
  return union === 0 ? 0 : inter / union;
}

function mappingForScore(score: number): 'exact' | 'substitute' | 'broad_match' {
  if (score >= 0.92) return 'exact';
  if (score >= 0.55) return 'substitute';
  return 'broad_match';
}

function mappingForHybrid(sim: number): 'exact' | 'substitute' | 'broad_match' {
  if (sim >= 0.72) return 'exact';
  if (sim >= 0.48) return 'substitute';
  return 'broad_match';
}

async function mapHeuristic(flags: AldiCliFlags): Promise<{ mapped: number; skipped: number }> {
  const sql = createNeonSql();

  const ingRows = (await sql`
    SELECT id, name, category FROM public.ingredients
  `) as IngRow[];

  let products = (await sql`
    SELECT id, name, brand, category, ingredients_text, breadcrumbs_json, en_name
    FROM public.retailer_catalog_products
    WHERE store_chain = ${SOURCE_STORE_CHAIN}
  `) as ProductRow[];

  if (flags.limit != null) {
    products = products.slice(0, flags.limit);
  }

  let mapped = 0;
  let skipped = 0;

  for (const p of products) {
    const matchText = matchTextForRetailerIngredientMapping(
      p.name,
      p.breadcrumbs_json,
      p.en_name
    );
    const hay = `${p.brand ?? ''} ${matchText}`;
    let best: { ing: IngRow; score: number } | null = null;
    for (const ing of ingRows) {
      const sc = scoreName(hay, ing.name);
      if (!best || sc > best.score) best = { ing, score: sc };
    }
    if (!best || best.score < 0.35) {
      skipped += 1;
      continue;
    }

    const mtype = mappingForScore(best.score);
    const confidence = best.score;

    if (flags.dryRun) {
      mapped += 1;
      continue;
    }

    await sql`
      INSERT INTO public.retailer_catalog_ingredient_map (
        retailer_catalog_product_id,
        ingredient_id,
        mapping_type,
        confidence
      )
      VALUES (
        ${p.id}::uuid,
        ${best.ing.id}::uuid,
        ${mtype}::public.retailer_ingredient_mapping_type,
        ${confidence}
      )
      ON CONFLICT (retailer_catalog_product_id, ingredient_id) DO UPDATE SET
        mapping_type = EXCLUDED.mapping_type,
        confidence = EXCLUDED.confidence
    `;
    mapped += 1;
  }

  return { mapped, skipped };
}

async function mapCloudflareEmbeddings(
  flags: AldiCliFlags
): Promise<{ mapped: number; skipped: number }> {
  const topK = Math.min(
    12,
    Math.max(1, Number(process.env.INGREDIENT_EMBED_TOP_K) || 4)
  );
  const minHybridFood = Math.min(
    0.999,
    Math.max(0.05, Number(process.env.INGREDIENT_EMBED_MIN_HYBRID) || 0.34)
  );
  const minHybridUnknown = Math.min(
    0.999,
    Math.max(
      minHybridFood,
      Number(process.env.INGREDIENT_EMBED_MIN_HYBRID_UNKNOWN) || 0.42
    )
  );
  const wCos = Math.min(
    0.95,
    Math.max(0.2, Number(process.env.INGREDIENT_HYBRID_WEIGHT_COS) || 0.55)
  );
  const wDice = 1 - wCos;
  const gapMs = Math.min(
    30_000,
    Math.max(0, Number(process.env.INGREDIENT_EMBED_GAP_MS) || 0)
  );

  const sql = createNeonSql();

  const ingRows = (await sql`
    SELECT id, name, category FROM public.ingredients
  `) as IngRow[];

  if (ingRows.length === 0) {
    throw new Error('No rows in public.ingredients — import or seed ingredients first.');
  }

  let products = (await sql`
    SELECT id, name, category, breadcrumbs_json, en_name
    FROM public.retailer_catalog_products
    WHERE store_chain = ${SOURCE_STORE_CHAIN}
  `) as ProductMapRow[];

  if (flags.limit != null) {
    products = products.slice(0, flags.limit);
  }

  const model =
    process.env.CLOUDFLARE_EMBEDDING_MODEL?.trim() ||
    DEFAULT_CLOUDFLARE_EMBEDDING_MODEL;

  const classified: {
    id: string;
    kind: 'food_drink' | 'non_food' | 'unknown';
    reason: string;
  }[] = [];

  let nonFood = 0;
  let foodDrink = 0;
  let unknown = 0;

  for (const p of products) {
    const { kind, reason } = classifyRetailerGroceryKind({
      name: p.name,
      category: p.category,
      breadcrumbs_json: p.breadcrumbs_json,
    });
    classified.push({ id: p.id, kind, reason });
    if (kind === 'non_food') nonFood += 1;
    else if (kind === 'food_drink') foodDrink += 1;
    else unknown += 1;
  }

  console.log(
    `Grocery classification: ${nonFood} non_food, ${foodDrink} food_drink, ${unknown} unknown (rules + category)`
  );

  if (!flags.dryRun) {
    for (const c of classified) {
      await sql`
        UPDATE public.retailer_catalog_products
        SET grocery_kind = ${c.kind},
            grocery_kind_at = NOW()
        WHERE id = ${c.id}::uuid
      `;
    }

    await sql`
      DELETE FROM public.retailer_catalog_ingredient_map AS m
      USING public.retailer_catalog_products AS p
      WHERE m.retailer_catalog_product_id = p.id
        AND lower(trim(p.store_chain)) = lower(${SOURCE_STORE_CHAIN})
        AND p.grocery_kind = 'non_food'
    `;
  }

  const mappable: { product: ProductMapRow; kind: 'food_drink' | 'unknown' }[] = [];
  for (let i = 0; i < products.length; i++) {
    const c = classified[i];
    if (c.kind === 'non_food') continue;
    mappable.push({
      product: products[i],
      kind: c.kind === 'food_drink' ? 'food_drink' : 'unknown',
    });
  }

  console.log(
    `Cloudflare embeddings: ${model} · ${ingRows.length} ingredients · ${mappable.length} products to map (non_food excluded) · topK=${topK} hybrid min≈${minHybridFood}/${minHybridUnknown} (food/unknown)`
  );

  const ingNames = ingRows.map((i) => i.name);
  console.log('Embedding ingredient names…');
  const ingVecs = await embedTextsCloudflare(ingNames, {
    model,
    gapMs,
    onProgress: (done, total) => {
      if (done === total || done % 100 === 0) {
        process.stdout.write(`\r  ingredients embedded: ${done}/${total}`);
      }
    },
  });
  console.log('');

  const prodTexts = mappable.map((x) =>
    matchTextForRetailerIngredientMapping(
      x.product.name,
      x.product.breadcrumbs_json,
      x.product.en_name
    )
  );
  console.log('Embedding product match text (name + HU→EN gloss + breadcrumb EN)…');
  const prodVecs = await embedTextsCloudflare(prodTexts, {
    model,
    gapMs,
    onProgress: (done, total) => {
      if (done === total || done % 500 === 0) {
        process.stdout.write(`\r  products embedded: ${done}/${total}`);
      }
    },
  });
  console.log('');

  let mapped = 0;
  let skipped = 0;
  let mapRows = 0;

  for (let i = 0; i < mappable.length; i++) {
    const p = mappable[i].product;
    const gk = mappable[i].kind;
    const q = prodVecs[i];
    const minH =
      gk === 'unknown' ? minHybridUnknown : minHybridFood;

    const matchLine = matchTextForRetailerIngredientMapping(
      p.name,
      p.breadcrumbs_json,
      p.en_name
    );
    let matches = topKIngredientHybrid({
      queryVec: q,
      ingVecs,
      productName: matchLine,
      ingNames,
      cosineFn: cosineSimilarity,
      k: topK,
      minCombined: minH,
      weightCos: wCos,
      weightDice: Math.max(0.05, Math.min(0.95, wDice)),
    });

    matches = filterHybridIngredientCandidates({
      productName: p.name,
      candidates: matches,
      ingredients: ingRows,
    });

    if (matches.length === 0) {
      skipped += 1;
      continue;
    }
    mapped += 1;

    if (flags.dryRun) {
      mapRows += matches.length;
      continue;
    }

    for (const m of matches) {
      const ing = ingRows[m.index];
      const mtype = mappingForHybrid(m.sim);
      await sql`
        INSERT INTO public.retailer_catalog_ingredient_map (
          retailer_catalog_product_id,
          ingredient_id,
          mapping_type,
          confidence
        )
        VALUES (
          ${p.id}::uuid,
          ${ing.id}::uuid,
          ${mtype}::public.retailer_ingredient_mapping_type,
          ${m.sim}
        )
        ON CONFLICT (retailer_catalog_product_id, ingredient_id) DO UPDATE SET
          mapping_type = EXCLUDED.mapping_type,
          confidence = EXCLUDED.confidence
      `;
      mapRows += 1;
    }
  }

  console.log(`retailer_catalog_ingredient_map rows written/updated: ${mapRows}`);
  return { mapped, skipped };
}

export async function mapToIngredients(
  flags: AldiCliFlags
): Promise<{ mapped: number; skipped: number }> {
  if (flags.embeddings) {
    return mapCloudflareEmbeddings(flags);
  }
  return mapHeuristic(flags);
}

async function main(): Promise<void> {
  const flags = parseAldiCli(process.argv.slice(2));
  if (flags.help) {
    console.log(aldiCliHelp());
    return;
  }
  const r = await mapToIngredients(flags);
  const mode = flags.embeddings ? 'Cloudflare hybrid + grocery_kind' : 'heuristic';
  console.log(`Ingredient map (${mode}): ${r.mapped} products linked, ${r.skipped} skipped (no match)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
