import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';
import { z } from 'zod';
import { resolveHealthScore } from '@/lib/pantry/health-score';
import { resolveStoreIdForBarcode } from '@/lib/pantry/resolve-store-product';
import { isPostgresUndefinedTable } from '@/lib/pg-errors';
import { pantryMigrationRequiredResponse } from '@/lib/api/pantry-migration-response';
import { pantryItemApiPayload } from '@/lib/pantry/pantry-item-response';
import { zPantryLocation } from '@/lib/pantry/locations';
import { fetchPantryDetailRow } from '@/lib/pantry/fetch-pantry-detail-row';
import { retailerCatalogProductSurfacedInApp } from '@/lib/retailer/grocery-kind';
import { bumpUserPantryVersion } from '@/lib/discover/pantry-version';

const CreatePantrySchema = z.object({
  ingredient_id: z.string().uuid().nullable().optional(),
  custom_label: z.string().nullable().optional(),
  retailer_catalog_product_id: z.string().uuid().nullable().optional(),
  store_product_ean: z.string().nullable().optional(),
  store_product_store_id: z.string().uuid().nullable().optional(),
  location: zPantryLocation.default('pantry'),
  quantity: z.number().positive().default(1),
  unit: z.string().default(''),
  best_before: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  health_score: z.string().nullable().optional(),
});

async function catalogProductName(id: string): Promise<string | null> {
  const rows = await sql`
    SELECT name FROM public.retailer_catalog_products
    WHERE id = ${id}::uuid
    LIMIT 1
  `;
  const n = (rows[0] as { name: string } | undefined)?.name;
  return n?.trim() ? n.trim() : null;
}

export async function GET(request: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const location = searchParams.get('location');

    const rows = location
      ? await sql`
          SELECT
            pi.*,
            i.name AS ingredient_name,
            i.category AS ingredient_category,
            i.nutriscore_grade AS ingredient_nutriscore_grade,
            i.additives_risk AS ingredient_additives_risk,
            sp.name AS store_product_name
          FROM public.pantry_items pi
          LEFT JOIN public.ingredients i ON i.id = pi.ingredient_id
          LEFT JOIN public.store_products sp
            ON sp.store_id = pi.store_product_store_id
            AND sp.ean = pi.store_product_ean
          WHERE pi.user_id = ${user.id}::uuid
            AND pi.location = ${location}::public.pantry_location
          ORDER BY
            CASE WHEN pi.best_before IS NULL THEN 1 ELSE 0 END,
            pi.best_before ASC NULLS LAST,
            pi.created_at DESC
        `
      : await sql`
          SELECT
            pi.*,
            i.name AS ingredient_name,
            i.category AS ingredient_category,
            i.nutriscore_grade AS ingredient_nutriscore_grade,
            i.additives_risk AS ingredient_additives_risk,
            sp.name AS store_product_name
          FROM public.pantry_items pi
          LEFT JOIN public.ingredients i ON i.id = pi.ingredient_id
          LEFT JOIN public.store_products sp
            ON sp.store_id = pi.store_product_store_id
            AND sp.ean = pi.store_product_ean
          WHERE pi.user_id = ${user.id}::uuid
          ORDER BY
            CASE WHEN pi.best_before IS NULL THEN 1 ELSE 0 END,
            pi.best_before ASC NULLS LAST,
            pi.created_at DESC
        `;

    return NextResponse.json({ items: rows || [] });
  } catch (error) {
    if (isPostgresUndefinedTable(error)) {
      return pantryMigrationRequiredResponse();
    }
    console.error('Error in pantry GET:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const validation = CreatePantrySchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json(
        { error: 'Invalid request data', details: validation.error.issues },
        { status: 400 }
      );
    }

    const d = validation.data;
    const ingredientId = d.ingredient_id ?? null;
    const labelTrim = d.custom_label?.trim() ?? null;
    const rcpId = d.retailer_catalog_product_id ?? null;

    if (rcpId) {
      const rcpRows = await sql`
        SELECT grocery_kind
        FROM public.retailer_catalog_products
        WHERE id = ${rcpId}::uuid
        LIMIT 1
      `;
      const gk = (rcpRows[0] as { grocery_kind: string } | undefined)?.grocery_kind;
      if (rcpRows[0] === undefined) {
        return NextResponse.json(
          { error: 'Unknown retailer_catalog_product_id' },
          { status: 400 }
        );
      }
      if (!retailerCatalogProductSurfacedInApp(gk)) {
        return NextResponse.json(
          { error: 'This catalog product cannot be linked (non-food / household)' },
          { status: 400 }
        );
      }
    }

    const ean = d.store_product_ean?.replace(/\D/g, '') || null;
    const storeProductStoreId =
      d.store_product_store_id ??
      (ean ? await resolveStoreIdForBarcode(ean) : null);

    if (ingredientId && labelTrim) {
      return NextResponse.json(
        { error: 'Provide either ingredient_id or custom_label, not both' },
        { status: 400 }
      );
    }

    let refinedCustom = ingredientId ? null : labelTrim;
    if (!ingredientId && !refinedCustom && rcpId) {
      refinedCustom = await catalogProductName(rcpId);
    }

    if (!ingredientId && !refinedCustom) {
      return NextResponse.json(
        { error: 'Provide ingredient_id, custom_label, or retailer_catalog_product_id' },
        { status: 400 }
      );
    }

    const health = await resolveHealthScore({
      ingredient_id: ingredientId,
      store_product_ean: ean,
      store_product_store_id: storeProductStoreId,
      retailer_catalog_product_id: rcpId,
      override: d.health_score ?? null,
    });

    let bestBefore: Date | null = null;
    if (d.best_before) {
      bestBefore = new Date(d.best_before);
      if (Number.isNaN(bestBefore.getTime())) bestBefore = null;
    }

    const rows = await sql`
      INSERT INTO public.pantry_items (
        user_id,
        ingredient_id,
        custom_label,
        retailer_catalog_product_id,
        store_product_ean,
        store_product_store_id,
        location,
        quantity,
        unit,
        best_before,
        health_score,
        notes,
        updated_at
      )
      VALUES (
        ${user.id}::uuid,
        ${ingredientId}::uuid,
        ${refinedCustom},
        ${rcpId}::uuid,
        ${ean},
        ${storeProductStoreId}::uuid,
        ${d.location}::public.pantry_location,
        ${d.quantity},
        ${d.unit},
        ${bestBefore},
        ${health},
        ${d.notes ?? null},
        NOW()
      )
      RETURNING *
    `;

    const created = rows[0] as Record<string, unknown>;
    const row = await fetchPantryDetailRow(created.id as string);
    if (!row) {
      return NextResponse.json({ error: 'Failed to load created item' }, { status: 500 });
    }
    await bumpUserPantryVersion(user.id);
    return NextResponse.json(pantryItemApiPayload(row));
  } catch (error) {
    if (isPostgresUndefinedTable(error)) {
      return pantryMigrationRequiredResponse();
    }
    console.error('Error in pantry POST:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
