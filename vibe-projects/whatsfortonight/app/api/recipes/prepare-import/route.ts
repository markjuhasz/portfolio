import { NextRequest, NextResponse } from 'next/server';
import { getExternalRecipeById } from '@/lib/recipes/external-apis';
import { transformExternalRecipe } from '@/lib/recipes/api-transformers';
import { hasGroq } from '@/lib/config/features';
import { normalizeImportedRecipe } from '@/lib/api/groq';
import {
  enrichRecipeWithApiNinjasNutrition,
  shouldEstimateNutrition,
} from '@/lib/nutrition/recipe-enrichment';

/**
 * Prepare recipe data for import - fetches and transforms external recipe
 * without saving to database. Used to pre-fill the import form.
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const source = searchParams.get('source');
    const recipeId = searchParams.get('recipeId');

    if (!source || !recipeId) {
      return NextResponse.json(
        { error: 'source and recipeId are required' },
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

    // Fetch recipe from external API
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
          message: apiError instanceof Error ? apiError.message : 'Unknown API error',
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

    console.log('Fetched external recipe:', {
      id: externalRecipe.id,
      title: externalRecipe.title,
      hasIngredients: !!externalRecipe.ingredients,
      ingredientsCount: externalRecipe.ingredients?.length || 0,
      hasInstructions: !!externalRecipe.instructions,
      instructionsCount: externalRecipe.instructions?.length || 0,
    });

    // Transform to internal format; optional Groq pass (same as POST /api/recipes/import)
    let transformedRecipe: ReturnType<typeof transformExternalRecipe>;
    try {
      transformedRecipe = transformExternalRecipe(externalRecipe);

      const skipGroq =
        searchParams.get('noGroq') === '1' || searchParams.get('noGroq') === 'true';
      if (!skipGroq && hasGroq()) {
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
          console.warn('Groq enrichment skipped (prepare-import):', groqErr);
        }
      }
      
      // Validate required fields
      if (!transformedRecipe.title || transformedRecipe.title.trim() === '') {
        throw new Error('Recipe title is required but was empty');
      }
      
      if (!transformedRecipe.ingredients || transformedRecipe.ingredients.length === 0) {
        console.warn('Recipe has no ingredients, adding placeholder');
        transformedRecipe.ingredients = [{
          id: 'ing-1',
          name: 'See source recipe for ingredients',
          quantity: 1,
          unit: 'item',
          notes: null,
          group: null,
        }];
      }
      
      if (!transformedRecipe.instructions || 
          (!transformedRecipe.instructions.detailed || transformedRecipe.instructions.detailed.length === 0)) {
        console.warn('Recipe has no instructions, adding placeholder');
        transformedRecipe.instructions = {
          detailed: [{
            step: 1,
            text: 'Follow the recipe instructions from the source website.',
            ingredients: [],
            duration: null,
          }],
          shortened: [{
            step: 1,
            text: 'Follow the recipe instructions from the source website.',
            ingredients: [],
          }],
        };
      }

      if (shouldEstimateNutrition(transformedRecipe)) {
        try {
          transformedRecipe = await enrichRecipeWithApiNinjasNutrition(transformedRecipe, {
            persistIngredientProfiles: true,
          });
        } catch (enrichmentError) {
          console.warn('API Ninjas nutrition enrichment skipped (prepare-import):', enrichmentError);
        }
      }
    } catch (transformError) {
      console.error('Error transforming recipe:', transformError);
      console.error('External recipe data:', JSON.stringify(externalRecipe, null, 2));
      return NextResponse.json(
        {
          error: 'Failed to transform recipe data',
          message: transformError instanceof Error ? transformError.message : 'Unknown transformation error',
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      recipe: transformedRecipe,
      external: {
        provider: externalRecipe.provider,
        id: externalRecipe.id,
        image: externalRecipe.image,
        sourceUrl: externalRecipe.sourceUrl,
      },
    });
  } catch (error) {
    console.error('Error preparing import:', error);
    return NextResponse.json(
      {
        error: 'Failed to prepare recipe for import',
        message: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    );
  }
}

