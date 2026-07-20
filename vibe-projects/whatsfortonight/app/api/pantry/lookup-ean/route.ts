import { NextRequest, NextResponse } from 'next/server';
import { getProductByBarcode } from '@/lib/api/openfoodfacts';
import {
  openFoodFactsProductFromNormalized,
  upsertStoreProductFromOff,
} from '@/lib/open-food-facts';
import { isPostgresUndefinedTable } from '@/lib/pg-errors';
import { pantryMigrationRequiredResponse } from '@/lib/api/pantry-migration-response';
import {
  describeGenericDatabaseError,
  responseForOpenFoodFactsFailure,
} from '@/lib/api/open-food-facts-lookup-errors';

/**
 * Public lookup: Open Food Facts is public data; we cache in store_products.
 * Saving to the user's pantry still requires POST /api/pantry (authenticated).
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const ean = (searchParams.get('ean') || '').replace(/\D/g, '');
    if (ean.length < 8) {
      return NextResponse.json(
        {
          code: 'INVALID_BARCODE',
          error:
            'Barcode must have at least 8 digits (after removing spaces and dashes).',
          hint: 'Use EAN-8, UPC-A, or EAN-13 from the package.',
        },
        { status: 400 }
      );
    }

    const result = await getProductByBarcode(ean);
    if (!result.ok) {
      return responseForOpenFoodFactsFailure(result.error);
    }

    const inner = (result.raw.product as Record<string, unknown> | undefined) ?? {};
    const legacy = openFoodFactsProductFromNormalized(result.product, inner);
    const p = result.product;

    const productPayload = {
      ean: p.ean,
      name: p.name,
      brand: p.brand,
      image_url: p.image_url,
      quantity_label: p.quantity,
      nutriscore_grade: p.nutriscore_grade,
      nova_group: p.nova_group,
      ecoscore_grade: p.ecoscore_grade ?? null,
      health_summary: p.health_summary,
      per_100g_nutrition: legacy.per_100g_nutrition,
      additives_tags: p.additives_tags,
      allergens_tags: p.allergens_tags,
      ingredients_text: p.ingredients_text,
    };

    try {
      await upsertStoreProductFromOff(legacy);
    } catch (dbErr) {
      if (isPostgresUndefinedTable(dbErr)) {
        return pantryMigrationRequiredResponse();
      }
      console.error('lookup-ean upsertStoreProductFromOff:', dbErr);
      const { message, hint } = describeGenericDatabaseError(dbErr);
      return NextResponse.json({
        product: productPayload,
        catalogSaved: false,
        code: 'CATALOG_SAVE_FAILED',
        error: message,
        hint,
      });
    }

    return NextResponse.json({
      product: productPayload,
      catalogSaved: true,
    });
  } catch (error) {
    if (isPostgresUndefinedTable(error)) {
      return pantryMigrationRequiredResponse();
    }
    console.error('Error in pantry lookup-ean:', error);
    return NextResponse.json(
      {
        code: 'INTERNAL_ERROR',
        error: 'Something went wrong during barcode lookup.',
        hint: 'Try again. If it keeps happening, check server logs.',
      },
      { status: 500 }
    );
  }
}
