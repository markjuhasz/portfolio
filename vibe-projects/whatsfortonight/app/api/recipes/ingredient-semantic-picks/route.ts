import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getSessionUser } from '@/lib/auth/session';
import { fetchIngredientSemanticStorePicks } from '@/lib/shopping/ingredient-semantic-picks';

const BodySchema = z.object({
  store_id: z.string().uuid(),
  query: z.string().min(2).max(220),
  limit: z.number().int().min(1).max(15).optional(),
});

/**
 * Semantic (pgvector) + lexical storefront matches for an ingredient-style query,
 * resolved to shelf SKUs when possible. Used by the recipe ingredients coverage UI.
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

    const { store_id, query, limit } = parsed.data;
    const result = await fetchIngredientSemanticStorePicks({
      storeId: store_id,
      query,
      limit,
    });

    return NextResponse.json({
      picks: result.picks,
      semantic_applied: result.semantic_applied,
      reason: result.reason,
    });
  } catch (e) {
    console.error('ingredient-semantic-picks:', e);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
