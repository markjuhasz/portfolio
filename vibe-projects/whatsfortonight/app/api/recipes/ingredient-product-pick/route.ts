import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getSessionUser } from '@/lib/auth/session';
import { insertIngredientProductPickEvent } from '@/lib/shopping/ingredient-product-pick-events';

const BodySchema = z.object({
  store_id: z.string().uuid(),
  recipe_id: z.string().uuid().nullable().optional(),
  ingredient_id: z.string().uuid().nullable().optional(),
  ingredient_name_snapshot: z.string().min(1).max(500),
  product_name_snapshot: z.string().min(1).max(500),
  store_product_ean: z.string().min(1).max(32).nullable().optional(),
  retailer_catalog_product_id: z.string().uuid().nullable().optional(),
  source: z.enum(['recipe_shopping_panel', 'ingredient_badge']),
});

/**
 * Record which product the user chose for a recipe ingredient (fire-and-forget from the client).
 */
export async function POST(request: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const parsed = BodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid request', details: parsed.error.issues },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const ean = d.store_product_ean?.trim() ?? '';
    const cat = d.retailer_catalog_product_id?.trim() ?? '';
    if (!ean && !cat) {
      return NextResponse.json(
        { error: 'Provide store_product_ean and/or retailer_catalog_product_id' },
        { status: 400 }
      );
    }

    await insertIngredientProductPickEvent({
      userId: user.id,
      storeId: d.store_id,
      recipeId: d.recipe_id?.trim() ? d.recipe_id : null,
      ingredientId: d.ingredient_id?.trim() ? d.ingredient_id : null,
      ingredientNameSnapshot: d.ingredient_name_snapshot,
      productNameSnapshot: d.product_name_snapshot,
      storeProductEan: ean || null,
      retailerCatalogProductId: cat || null,
      source: d.source,
    });

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error('ingredient-product-pick:', e);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
