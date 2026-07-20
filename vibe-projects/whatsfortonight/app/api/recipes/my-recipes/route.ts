import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';
import { Recipe } from '@/lib/types/recipe';
import { enrichRecipeRowsWithCoverage } from '@/lib/matching/enrich-recipes-api';

export async function GET(request: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const type = searchParams.get('type') || 'all';
    const storeIdParam = (searchParams.get('store_id') || '').trim();

    const results: Array<Recipe & { uploader_email?: string | null }> = [];

    if (type === 'uploads' || type === 'all') {
      const uploadedRecipes = await sql`
        SELECT * FROM public.recipes
        WHERE user_id = ${user.id}::uuid
        ORDER BY created_at DESC
      `;

      if (uploadedRecipes?.length) {
        const profileRows = await sql`
          SELECT email FROM public.user_profiles WHERE id = ${user.id}::uuid LIMIT 1
        `;
        const email =
          (profileRows[0] as { email: string | null } | undefined)?.email ?? null;

        uploadedRecipes.forEach((row) => {
          const recipe = row as Recipe;
          results.push({
            ...recipe,
            uploader_email: email,
          });
        });
      }
    }

    if (type === 'likes' || type === 'all') {
      const likes = await sql`
        SELECT recipe_id FROM public.recipe_likes WHERE user_id = ${user.id}::uuid
      `;

      if (likes?.length) {
        const recipeIds = likes.map((l) => (l as { recipe_id: string }).recipe_id);
        const likedRecipes = await sql`
          SELECT * FROM public.recipes
          WHERE id = ANY(${recipeIds}::uuid[])
          ORDER BY created_at DESC
        `;

        if (likedRecipes?.length) {
          const userIds = [
            ...new Set(
              likedRecipes
                .map((r) => (r as { user_id: string | null }).user_id)
                .filter(Boolean)
            ),
          ] as string[];

          const userProfilesMap = new Map<string, string | null>();
          if (userIds.length > 0) {
            const profiles = await sql`
              SELECT id, email FROM public.user_profiles
              WHERE id = ANY(${userIds}::uuid[])
            `;
            profiles.forEach((profile) => {
              const p = profile as { id: string; email: string | null };
              userProfilesMap.set(p.id, p.email);
            });
          }

          likedRecipes.forEach((row) => {
            const recipe = row as Recipe & { user_id: string | null };
            if (!results.find((r) => r.id === recipe.id)) {
              results.push({
                ...recipe,
                uploader_email: recipe.user_id
                  ? userProfilesMap.get(recipe.user_id) || null
                  : null,
              });
            }
          });
        }
      }
    }

    const enriched = await enrichRecipeRowsWithCoverage(
      results as unknown as Record<string, unknown>[],
      { userId: user.id, storeId: storeIdParam || null }
    );

    return NextResponse.json({
      recipes: enriched,
      total: enriched.length,
    });
  } catch (error) {
    console.error('Error fetching my recipes:', error);
    return NextResponse.json(
      {
        error: 'Failed to fetch recipes',
        message: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    );
  }
}
