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

const PatchPantrySchema = z.object({
  ingredient_id: z.string().uuid().nullable().optional(),
  custom_label: z.string().nullable().optional(),
  retailer_catalog_product_id: z.string().uuid().nullable().optional(),
  store_product_ean: z.string().nullable().optional(),
  store_product_store_id: z.string().uuid().nullable().optional(),
  location: zPantryLocation.optional(),
  quantity: z.number().positive().optional(),
  unit: z.string().optional(),
  best_before: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  health_score: z.string().nullable().optional(),
});

async function assertOwner(userId: string, id: string) {
  const found = await sql`
    SELECT user_id FROM public.pantry_items WHERE id = ${id}::uuid LIMIT 1
  `;
  const row = found[0] as { user_id: string } | undefined;
  if (!row) return { ok: false as const, status: 404 as const };
  if (row.user_id !== userId) return { ok: false as const, status: 403 as const };
  return { ok: true as const };
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const gate = await assertOwner(user.id, id);
    if (!gate.ok) {
      return NextResponse.json(
        { error: gate.status === 404 ? 'Not found' : 'Forbidden' },
        { status: gate.status }
      );
    }

    const row = await fetchPantryDetailRow(id);
    if (!row) {
      return NextResponse.json({ item: null, normalized_product: null, retailer_catalog: null });
    }
    return NextResponse.json(pantryItemApiPayload(row));
  } catch (error) {
    if (isPostgresUndefinedTable(error)) {
      return pantryMigrationRequiredResponse();
    }
    console.error('Error in pantry GET [id]:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const gate = await assertOwner(user.id, id);
    if (!gate.ok) {
      return NextResponse.json(
        { error: gate.status === 404 ? 'Not found' : 'Forbidden' },
        { status: gate.status }
      );
    }

    const body = await request.json();
    const validation = PatchPantrySchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: 'Invalid request data', details: validation.error.issues },
        { status: 400 }
      );
    }

    const existingRows = await sql`
      SELECT * FROM public.pantry_items WHERE id = ${id}::uuid LIMIT 1
    `;
    const existing = existingRows[0] as Record<string, unknown>;
    if (!existing) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    const v = validation.data;

    let nextIngredientId =
      v.ingredient_id !== undefined
        ? v.ingredient_id
        : (existing.ingredient_id as string | null);
    let nextCustom =
      v.custom_label !== undefined
        ? v.custom_label?.trim() ?? null
        : (existing.custom_label as string | null);
    const nextEan =
      v.store_product_ean !== undefined
        ? v.store_product_ean?.replace(/\D/g, '') || null
        : (existing.store_product_ean as string | null);

    let nextStoreProductStoreId: string | null =
      v.store_product_store_id !== undefined
        ? v.store_product_store_id
        : (existing.store_product_store_id as string | null);
    if (v.store_product_ean !== undefined) {
      nextStoreProductStoreId = nextEan
        ? (await resolveStoreIdForBarcode(nextEan)) ?? nextStoreProductStoreId
        : null;
    }

    let nextRcpId: string | null =
      v.retailer_catalog_product_id !== undefined
        ? v.retailer_catalog_product_id
        : (existing.retailer_catalog_product_id as string | null);

    if (v.retailer_catalog_product_id !== undefined && nextRcpId) {
      const rcpRows = await sql`
        SELECT grocery_kind
        FROM public.retailer_catalog_products
        WHERE id = ${nextRcpId}::uuid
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

    if (v.ingredient_id !== undefined || v.custom_label !== undefined) {
      if (nextIngredientId && nextCustom) {
        return NextResponse.json(
          { error: 'Provide either ingredient_id or custom_label, not both' },
          { status: 400 }
        );
      }
      if (!nextIngredientId && !nextCustom) {
        return NextResponse.json(
          { error: 'Cannot clear both ingredient_id and custom_label' },
          { status: 400 }
        );
      }
    }

    const nextLocation = v.location ?? (existing.location as string);
    const nextQty = v.quantity ?? Number(existing.quantity);
    const nextUnit = v.unit ?? (existing.unit as string);

    let nextBest: Date | null = existing.best_before as Date | null;
    if (v.best_before !== undefined) {
      nextBest = v.best_before ? new Date(v.best_before) : null;
      if (nextBest && Number.isNaN(nextBest.getTime())) nextBest = null;
    }

    const nextNotes = v.notes !== undefined ? v.notes : (existing.notes as string | null);

    let nextHealth: string | null;
    if (v.health_score !== undefined) {
      nextHealth = v.health_score;
    } else if (
      v.ingredient_id !== undefined ||
      v.store_product_ean !== undefined ||
      v.store_product_store_id !== undefined ||
      v.retailer_catalog_product_id !== undefined
    ) {
      nextHealth = await resolveHealthScore({
        ingredient_id: nextIngredientId,
        store_product_ean: nextEan,
        store_product_store_id: nextStoreProductStoreId,
        retailer_catalog_product_id: nextRcpId,
        override: null,
      });
    } else {
      nextHealth = existing.health_score as string | null;
    }

    await sql`
      UPDATE public.pantry_items SET
        ingredient_id = ${nextIngredientId}::uuid,
        custom_label = ${nextCustom},
        retailer_catalog_product_id = ${nextRcpId}::uuid,
        store_product_ean = ${nextEan},
        store_product_store_id = ${nextStoreProductStoreId}::uuid,
        location = ${nextLocation}::public.pantry_location,
        quantity = ${nextQty},
        unit = ${nextUnit},
        best_before = ${nextBest},
        health_score = ${nextHealth},
        notes = ${nextNotes},
        updated_at = NOW()
      WHERE id = ${id}::uuid
    `;

    const row = await fetchPantryDetailRow(id);
    if (!row) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    await bumpUserPantryVersion(user.id);
    return NextResponse.json(pantryItemApiPayload(row));
  } catch (error) {
    if (isPostgresUndefinedTable(error)) {
      return pantryMigrationRequiredResponse();
    }
    console.error('Error in pantry PATCH:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const gate = await assertOwner(user.id, id);
    if (!gate.ok) {
      return NextResponse.json(
        { error: gate.status === 404 ? 'Not found' : 'Forbidden' },
        { status: gate.status }
      );
    }

    await sql`DELETE FROM public.pantry_items WHERE id = ${id}::uuid`;
    await bumpUserPantryVersion(user.id);
    return NextResponse.json({ success: true });
  } catch (error) {
    if (isPostgresUndefinedTable(error)) {
      return pantryMigrationRequiredResponse();
    }
    console.error('Error in pantry DELETE:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
