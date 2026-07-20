/**
 * Groq LLM maps retailer_catalog_products → ingredients in small batches (handles HU names + misleading
 * breadcrumbs better than cosine alone). Requires GROQ_API_KEY. Prefer migration 023 applied for Iceberg
 * lettuce / extra tofu rows.
 *
 * Usage (repo root):
 *   npx tsx scripts/aldi/llm-batch-ingredient-map.ts --dry-run
 *   npx tsx scripts/aldi/llm-batch-ingredient-map.ts --batch-size=16 --limit=120
 */

import '../load-env';
import { createNeonSql } from '../../lib/db/neon';
import { getGroqClient } from '../../lib/groq/client';
import { matchTextForRetailerIngredientMapping } from '../../lib/ingestion/retailer-product-match-text';
import { SOURCE_STORE_CHAIN } from './constants';

const MODEL = 'llama-3.3-70b-versatile';

type IngRow = { id: string; name: string; category: string };

function extractJson(text: string): string {
  const t = text.trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) return fence[1].trim();
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a >= 0 && b > a) return t.slice(a, b + 1);
  return t;
}

function parseArgs(argv: string[]) {
  let dryRun = false;
  let batchSize = 16;
  let limit: number | null = null;
  for (const arg of argv) {
    if (arg === '--dry-run') dryRun = true;
    const b = arg.match(/^--batch-size=(\d+)$/i);
    if (b) batchSize = Math.min(36, Math.max(4, parseInt(b[1], 10)));
    const l = arg.match(/^--limit=(\d+)$/i);
    if (l) limit = parseInt(l[1], 10);
  }
  return { dryRun, batchSize, limit };
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(
      'Usage: npx tsx scripts/aldi/llm-batch-ingredient-map.ts [--dry-run] [--batch-size=16] [--limit=N]'
    );
    return;
  }

  const { dryRun, batchSize, limit } = parseArgs(argv);
  const sql = createNeonSql();
  const groq = getGroqClient();

  const ingRows = (await sql`
    SELECT id, name, category FROM public.ingredients ORDER BY lower(name)
  `) as IngRow[];

  const ingList = ingRows.map((r) => `${r.name} [${r.category}]`).join('\n');
  const nameToId = new Map(ingRows.map((r) => [r.name.toLowerCase().trim(), r.id]));

  let products = (await sql`
    SELECT id::text, name, category, breadcrumbs_json, en_name,
      COALESCE(grocery_kind, 'unknown') AS grocery_kind
    FROM public.retailer_catalog_products
    WHERE lower(trim(store_chain)) = lower(${SOURCE_STORE_CHAIN})
      AND COALESCE(grocery_kind, 'unknown') <> 'non_food'
    ORDER BY name
  `) as Array<{
    id: string;
    name: string;
    category: string | null;
    breadcrumbs_json: unknown;
    en_name: string | null;
    grocery_kind: string;
  }>;

  if (limit != null) products = products.slice(0, limit);

  console.log(
    `LLM batch map: ${products.length} SKUs · ${ingRows.length} ingredients · batch=${batchSize} · dryRun=${dryRun}`
  );

  let written = 0;

  for (let i = 0; i < products.length; i += batchSize) {
    const chunk = products.slice(i, i + batchSize);
    const payload = chunk.map((p) => ({
      retailer_catalog_product_id: p.id,
      name: p.name,
      storefront_category: p.category,
      grocery_kind: p.grocery_kind,
      embedding_hint: matchTextForRetailerIngredientMapping(
        p.name,
        p.breadcrumbs_json,
        p.en_name
      ),
    }));

    const system = `You assign each retail product to exactly ONE ingredient name from the catalog list (English names).
Critical rules:
- **Tofu** (product name contains "tofu") → map to Firm tofu, Silken tofu, or Smoked tofu — never to dairy cheese, even if breadcrumbs mention plant cheese / Növényi sajt.
- **Jégsaláta / iceberg** → Iceberg lettuce (not animal fats like Schmaltz or oils).
- If no reasonable ingredient exists, set ingredient_name to null and skip_reason to a short explanation.
Reply with ONLY JSON: {"mappings":[{"retailer_catalog_product_id":"uuid","ingredient_name":"string or null","skip_reason":"string or null"}]}`;

    const user = `CATALOG:\n${ingList}\n\nPRODUCTS:\n${JSON.stringify(payload, null, 2)}`;

    const completion = await groq.chat.completions.create({
      model: MODEL,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      temperature: 0.1,
      max_tokens: 4096,
    });

    const raw = completion.choices[0]?.message?.content;
    if (!raw) throw new Error('Empty Groq response');

    let parsed: {
      mappings: Array<{
        retailer_catalog_product_id: string;
        ingredient_name: string | null;
        skip_reason?: string | null;
      }>;
    };
    try {
      parsed = JSON.parse(extractJson(raw)) as typeof parsed;
    } catch (e) {
      console.error('JSON parse failed at offset', i, (raw || '').slice(0, 400));
      throw e;
    }

    for (const m of parsed.mappings ?? []) {
      if (!m.ingredient_name?.trim()) continue;
      const iid = nameToId.get(m.ingredient_name.toLowerCase().trim());
      if (!iid) {
        console.warn('Unknown ingredient name (add to DB):', m.ingredient_name, m.retailer_catalog_product_id);
        continue;
      }
      if (dryRun) {
        written += 1;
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
          ${m.retailer_catalog_product_id}::uuid,
          ${iid}::uuid,
          'substitute'::public.retailer_ingredient_mapping_type,
          0.82
        )
        ON CONFLICT (retailer_catalog_product_id, ingredient_id) DO UPDATE SET
          mapping_type = EXCLUDED.mapping_type,
          confidence = EXCLUDED.confidence
      `;
      written += 1;
    }
  }

  console.log(dryRun ? `Dry-run: would write ~${written} maps (counted post-parse)` : `Wrote/updated ${written} map rows`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
