import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';
import { getExternalRecipeById } from '@/lib/recipes/external-apis';
import { transformExternalRecipe } from '@/lib/recipes/api-transformers';
import { hasGroq } from '@/lib/config/features';
import { normalizeImportedRecipe } from '@/lib/api/groq';
import {
  enrichRecipeWithApiNinjasNutrition,
  shouldEstimateNutrition,
} from '@/lib/nutrition/recipe-enrichment';

export async function POST(request: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const source = body.source as string | undefined;
    const recipeId = (body.externalId ?? body.recipeId) as string | undefined;
    const groqCleanup = body.groqCleanup === true;

    if (!source || !recipeId) {
      return NextResponse.json(
        { error: 'source and externalId (or recipeId) are required' },
        { status: 400 }
      );
    }

    const validSources = [
      'spoonacular',
      'edamam',
      'themealdb',
      'recipepuppy',
      'dummyjson',
      'apininjas',
    ];
    if (!validSources.includes(source)) {
      return NextResponse.json(
        { error: `Invalid source. Must be one of: ${validSources.join(', ')}` },
        { status: 400 }
      );
    }

    let externalRecipe: Awaited<ReturnType<typeof getExternalRecipeById>>;
    try {
      externalRecipe = await getExternalRecipeById(
        source as
          | 'spoonacular'
          | 'edamam'
          | 'themealdb'
          | 'recipepuppy'
          | 'dummyjson'
          | 'apininjas',
        recipeId
      );
    } catch (apiError) {
      console.error('Error fetching recipe from external API:', apiError);
      return NextResponse.json(
        {
          error: 'Failed to fetch recipe from external API',
          message:
            apiError instanceof Error ? apiError.message : 'Unknown API error',
        },
        { status: 500 }
      );
    }

    if (!externalRecipe) {
      console.error(`Recipe not found: source=${source}, recipeId=${recipeId}`);
      return NextResponse.json(
        { error: 'Recipe not found in external API' },
        { status: 404 }
      );
    }

    const existing = await sql`
      SELECT id, title FROM public.recipes
      WHERE source_provider = ${source} AND source_id = ${String(recipeId)}
      LIMIT 1
    `;
    if (existing.length) {
      const row = existing[0] as { id: string; title: string };
      return NextResponse.json(
        {
          error: 'Recipe already imported',
          recipe_id: row.id,
          recipe_title: row.title,
        },
        { status: 409 }
      );
    }

    let transformedRecipe: ReturnType<typeof transformExternalRecipe>;
    try {
      transformedRecipe = transformExternalRecipe(externalRecipe);

      if (groqCleanup && hasGroq()) {
        try {
          const groqRecipe = await normalizeImportedRecipe(externalRecipe);
          transformedRecipe = {
            ...transformedRecipe,
            title: groqRecipe.title || transformedRecipe.title,
            description: groqRecipe.description ?? transformedRecipe.description,
            baseServings: groqRecipe.baseServings,
            prepTime: groqRecipe.prepTime,
            cookTime: groqRecipe.cookTime,
            difficulty: groqRecipe.difficulty,
            cuisine: groqRecipe.cuisine,
            category: groqRecipe.category,
            ingredients: groqRecipe.ingredients.length
              ? groqRecipe.ingredients
              : transformedRecipe.ingredients,
            instructions: groqRecipe.instructions.detailed?.length
              ? groqRecipe.instructions
              : transformedRecipe.instructions,
            nutrition: groqRecipe.nutrition,
          };
        } catch (groqErr) {
          console.warn('Groq cleanup skipped:', groqErr);
        }
      }

      if (!transformedRecipe.title || transformedRecipe.title.trim() === '') {
        throw new Error('Recipe title is required but was empty');
      }

      if (
        !transformedRecipe.ingredients ||
        transformedRecipe.ingredients.length === 0
      ) {
        transformedRecipe.ingredients = [
          {
            id: 'ing-1',
            name: 'See source recipe for ingredients',
            quantity: 1,
            unit: 'item',
            notes: null,
            group: null,
          },
        ];
      }

      if (
        !transformedRecipe.instructions ||
        !transformedRecipe.instructions.detailed ||
        transformedRecipe.instructions.detailed.length === 0
      ) {
        transformedRecipe.instructions = {
          detailed: [
            {
              step: 1,
              text: 'Follow the recipe instructions from the source website.',
              ingredients: [],
              duration: null,
            },
          ],
          shortened: [
            {
              step: 1,
              text: 'Follow the recipe instructions from the source website.',
              ingredients: [],
            },
          ],
        };
      }

      if (shouldEstimateNutrition(transformedRecipe)) {
        try {
          transformedRecipe = await enrichRecipeWithApiNinjasNutrition(transformedRecipe, {
            persistIngredientProfiles: true,
          });
        } catch (enrichmentError) {
          console.warn('API Ninjas nutrition enrichment skipped (import):', enrichmentError);
        }
      }
    } catch (transformError) {
      console.error('Error transforming recipe:', transformError);
      return NextResponse.json(
        {
          error: 'Failed to transform recipe data',
          message:
            transformError instanceof Error
              ? transformError.message
              : 'Unknown transformation error',
        },
        { status: 500 }
      );
    }

    const recipeDataJson = JSON.stringify({
      ingredients: transformedRecipe.ingredients,
      instructions: transformedRecipe.instructions,
      nutrition: transformedRecipe.nutrition,
    });

    const inserted = await sql`
      INSERT INTO public.recipes (
        user_id,
        title,
        description,
        image_url,
        source_url,
        base_servings,
        prep_time,
        cook_time,
        difficulty,
        cuisine,
        category,
        recipe_data,
        source_provider,
        source_id
      )
      VALUES (
        ${user.id}::uuid,
        ${transformedRecipe.title},
        ${transformedRecipe.description},
        ${externalRecipe.image || null},
        ${externalRecipe.sourceUrl || null},
        ${transformedRecipe.baseServings},
        ${transformedRecipe.prepTime},
        ${transformedRecipe.cookTime},
        ${transformedRecipe.difficulty},
        ${transformedRecipe.cuisine},
        ${transformedRecipe.category},
        ${recipeDataJson}::jsonb,
        ${source},
        ${String(recipeId)}
      )
      RETURNING *
    `;

    return NextResponse.json({
      success: true,
      recipe: inserted[0],
    });
  } catch (error) {
    console.error('Error importing recipe:', error);
    return NextResponse.json(
      {
        error: 'Failed to import recipe',
        message: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    );
  }
}
