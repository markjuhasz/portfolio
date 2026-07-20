/**
 * Persist raw HTML, normalized retailer rows, prices, and nutrition (Neon).
 */

import '../load-env';
import { createHash } from 'crypto';
import { createNeonSql } from '../../lib/db/neon';
import type { NormalizedCatalogRow } from './normalize-products';

export function checksumHtml(html: string): string {
  return createHash('sha256').update(html, 'utf8').digest('hex');
}

export type SaveProductsOptions = {
  dryRun?: boolean;
  rawJson?: Record<string, unknown> | null;
  /** Skip store_products_raw insert (ROKSH JSON path uses placeholder HTML — saves one Neon round-trip per product). */
  skipRawSnapshot?: boolean;
};

type NeonSql = ReturnType<typeof createNeonSql>;

export async function upsertRawSnapshot(
  sql: NeonSql,
  input: {
    sourceStoreChain: string;
    sourceUrl: string;
    rawHtml: string;
    rawJson?: Record<string, unknown> | null;
    scrapedAt?: Date;
  },
  opts: SaveProductsOptions
): Promise<void> {
  if (opts.skipRawSnapshot) {
    return;
  }
  const scrapedAt = input.scrapedAt ?? new Date();
  const checksum = checksumHtml(input.rawHtml);
  const rawJson = input.rawJson ?? null;

  if (opts.dryRun) {
    console.log(`[dry-run] raw snapshot ${input.sourceUrl} checksum=${checksum.slice(0, 12)}…`);
    return;
  }

  await sql`
    INSERT INTO public.store_products_raw (
      source_store_chain,
      source_url,
      raw_html,
      raw_json,
      scraped_at,
      checksum
    )
    VALUES (
      ${input.sourceStoreChain},
      ${input.sourceUrl},
      ${input.rawHtml},
      ${rawJson ? JSON.stringify(rawJson) : null}::jsonb,
      ${scrapedAt.toISOString()}::timestamptz,
      ${checksum}
    )
    ON CONFLICT (source_store_chain, source_url, checksum) DO UPDATE SET
      scraped_at = EXCLUDED.scraped_at
  `;
}

export async function upsertCatalogProduct(
  sql: NeonSql,
  row: NormalizedCatalogRow,
  opts: SaveProductsOptions
): Promise<string | null> {
  const breadcrumbs = row.breadcrumbs_json ? JSON.stringify(row.breadcrumbs_json) : null;
  const lastSeen = new Date();

  if (opts.dryRun) {
    console.log(`[dry-run] catalog ${row.source_url} ${row.name}`);
    return null;
  }

  const inserted = await sql`
    INSERT INTO public.retailer_catalog_products (
      store_chain,
      region,
      name,
      brand,
      category,
      breadcrumbs_json,
      pack_size,
      unit,
      image_url,
      source_url,
      seo_category_slug,
      seo_product_slug,
      last_seen_at,
      ingredients_text,
      allergen_text,
      storage_notes,
      availability_text,
      barcode_hint,
      updated_at
    )
    VALUES (
      ${row.store_chain},
      ${row.region},
      ${row.name},
      ${row.brand},
      ${row.category},
      ${breadcrumbs}::jsonb,
      ${row.pack_size},
      ${row.unit},
      ${row.image_url},
      ${row.source_url},
      ${row.seo_category_slug},
      ${row.seo_product_slug},
      ${lastSeen.toISOString()}::timestamptz,
      ${row.ingredients_text},
      ${row.allergen_text},
      ${row.storage_notes},
      ${row.availability_text},
      ${row.barcode_hint},
      ${lastSeen.toISOString()}::timestamptz
    )
    ON CONFLICT (store_chain, source_url) DO UPDATE SET
      name = EXCLUDED.name,
      brand = EXCLUDED.brand,
      category = EXCLUDED.category,
      breadcrumbs_json = EXCLUDED.breadcrumbs_json,
      pack_size = EXCLUDED.pack_size,
      unit = EXCLUDED.unit,
      image_url = EXCLUDED.image_url,
      seo_category_slug = EXCLUDED.seo_category_slug,
      seo_product_slug = EXCLUDED.seo_product_slug,
      last_seen_at = EXCLUDED.last_seen_at,
      ingredients_text = EXCLUDED.ingredients_text,
      allergen_text = EXCLUDED.allergen_text,
      storage_notes = EXCLUDED.storage_notes,
      availability_text = EXCLUDED.availability_text,
      barcode_hint = EXCLUDED.barcode_hint,
      updated_at = EXCLUDED.updated_at
    RETURNING id
  `;

  const id = (inserted[0] as { id: string } | undefined)?.id;
  return id ?? null;
}

export async function upsertPriceRow(
  sql: NeonSql,
  input: {
    retailerCatalogProductId: string;
    price: number | null;
    currency: string;
    promoPrice: number | null;
    scrapedAt?: Date;
  },
  opts: SaveProductsOptions
): Promise<void> {
  if (opts.dryRun) {
    console.log(`[dry-run] price product=${input.retailerCatalogProductId} ${input.price} ${input.currency}`);
    return;
  }
  const scrapedAt = input.scrapedAt ?? new Date();

  await sql`
    INSERT INTO public.retailer_catalog_prices (
      retailer_catalog_product_id,
      price,
      currency,
      promo_price,
      scraped_at
    )
    VALUES (
      ${input.retailerCatalogProductId}::uuid,
      ${input.price},
      ${input.currency},
      ${input.promoPrice},
      ${scrapedAt.toISOString()}::timestamptz
    )
    ON CONFLICT ON CONSTRAINT uq_retailer_catalog_prices_product_day DO UPDATE SET
      price = EXCLUDED.price,
      currency = EXCLUDED.currency,
      promo_price = EXCLUDED.promo_price,
      scraped_at = EXCLUDED.scraped_at
  `;
}

export async function upsertNutritionRow(
  sql: NeonSql,
  input: {
    retailerCatalogProductId: string;
    nutrition: NonNullable<NormalizedCatalogRow['nutrition']>;
    scrapedAt?: Date;
  },
  opts: SaveProductsOptions
): Promise<void> {
  const n = input.nutrition;
  const basis = n.basis === '100ml' ? '100ml' : '100g';
  const scrapedAt = input.scrapedAt ?? new Date();

  if (opts.dryRun) {
    console.log(`[dry-run] nutrition product=${input.retailerCatalogProductId}`);
    return;
  }

  await sql`
    INSERT INTO public.retailer_catalog_nutrition (
      retailer_catalog_product_id,
      energy_kj,
      energy_kcal,
      fat,
      saturated_fat,
      carbs,
      sugar,
      fiber,
      protein,
      salt,
      nutrition_basis,
      scraped_at
    )
    VALUES (
      ${input.retailerCatalogProductId}::uuid,
      ${n.energyKj ?? null},
      ${n.energyKcal ?? null},
      ${n.fat ?? null},
      ${n.saturatedFat ?? null},
      ${n.carbs ?? null},
      ${n.sugar ?? null},
      ${n.fiber ?? null},
      ${n.protein ?? null},
      ${n.salt ?? null},
      ${basis},
      ${scrapedAt.toISOString()}::timestamptz
    )
    ON CONFLICT (retailer_catalog_product_id) DO UPDATE SET
      energy_kj = EXCLUDED.energy_kj,
      energy_kcal = EXCLUDED.energy_kcal,
      fat = EXCLUDED.fat,
      saturated_fat = EXCLUDED.saturated_fat,
      carbs = EXCLUDED.carbs,
      sugar = EXCLUDED.sugar,
      fiber = EXCLUDED.fiber,
      protein = EXCLUDED.protein,
      salt = EXCLUDED.salt,
      nutrition_basis = EXCLUDED.nutrition_basis,
      scraped_at = EXCLUDED.scraped_at
  `;
}

export async function saveParsedProductPipeline(
  row: NormalizedCatalogRow,
  rawHtml: string,
  rawJson: Record<string, unknown> | null | undefined,
  opts: SaveProductsOptions
): Promise<{ catalogProductId: string | null }> {
  const sql = createNeonSql();

  await upsertRawSnapshot(
    sql,
    {
      sourceStoreChain: row.store_chain,
      sourceUrl: row.source_url,
      rawHtml,
      rawJson: rawJson ?? null,
    },
    opts
  );

  const catalogProductId = await upsertCatalogProduct(sql, row, opts);
  if (opts.dryRun || !catalogProductId) {
    return { catalogProductId: catalogProductId ?? null };
  }

  await upsertPriceRow(
    sql,
    {
      retailerCatalogProductId: catalogProductId,
      price: row.price,
      currency: row.currency,
      promoPrice: row.promo_price,
    },
    opts
  );

  if (row.nutrition) {
    await upsertNutritionRow(
      sql,
      { retailerCatalogProductId: catalogProductId, nutrition: row.nutrition },
      opts
    );
  }

  return { catalogProductId };
}
