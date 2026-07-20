import type { ExternalRecipe } from '@/lib/types/external-recipe';
import type { Recipe } from '@/lib/types/recipe';
import type { ProcessedRecipeInput } from '@/lib/types/recipe';
import { getExternalRecipeById } from '@/lib/recipes/external-apis';
import { transformExternalRecipe } from '@/lib/recipes/api-transformers';
export {
  isDatabaseRecipeId,
  parseExternalCompositeId,
  type ExternalProvider,
} from '@/lib/recipes/recipe-id';
import { parseExternalCompositeId } from '@/lib/recipes/recipe-id';

function processedToRecipe(
  compositeId: string,
  ext: ExternalRecipe,
  processed: ProcessedRecipeInput
): Recipe {
  const now = new Date().toISOString();
  return {
    id: compositeId,
    user_id: null,
    title: processed.title,
    description: processed.description || null,
    image_url: ext.image ?? null,
    source_url: ext.sourceUrl ?? null,
    base_servings: processed.baseServings,
    prep_time: processed.prepTime,
    cook_time: processed.cookTime,
    difficulty: processed.difficulty,
    cuisine: processed.cuisine || null,
    category: processed.category || null,
    recipe_data: {
      ingredients: processed.ingredients,
      instructions: processed.instructions,
      nutrition: processed.nutrition,
    },
    created_at: now,
    updated_at: now,
  };
}

export async function loadRecipeByCompositeExternalId(
  compositeId: string
): Promise<Recipe | null> {
  const parsed = parseExternalCompositeId(compositeId);
  if (!parsed) return null;

  const external = await getExternalRecipeById(parsed.provider, parsed.recipeId);
  if (!external) return null;

  const processed = transformExternalRecipe(external);
  return processedToRecipe(compositeId, external, processed);
}
