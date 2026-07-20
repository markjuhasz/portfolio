import { sql } from '@/lib/db';
import { Recipe } from '@/lib/types/recipe';
import { ingredientCoveredByNameSet } from '@/lib/shopping/store-match';
import { getPantryAndShelfNamesLower } from '@/lib/matching/pantry-availability';

export interface RecipeMatch {
  recipe: Recipe;
  match_percentage: number;
  matching_ingredients: string[];
  missing_ingredients: string[];
}

export async function matchRecipesToFridge(
  userId: string,
  limit: number = 50
): Promise<RecipeMatch[]> {
  const availableItems = await getPantryAndShelfNamesLower(userId);

  const recipes = await sql`
    SELECT * FROM public.recipes LIMIT ${limit * 2}
  `;

  if (!recipes?.length) {
    return [];
  }

  const matches: RecipeMatch[] = recipes
    .map((row) => {
      const recipe = row as Recipe;
      if (!recipe.recipe_data?.ingredients) {
        return null;
      }

      const recipeIngredients = recipe.recipe_data.ingredients as Array<{
        name: string;
      }>;
      const totalIngredients = recipeIngredients.length;

      if (totalIngredients === 0) {
        return null;
      }

      const matchingIngredients: string[] = [];
      const missingIngredients: string[] = [];

      recipeIngredients.forEach((ingredient) => {
        if (ingredientCoveredByNameSet(ingredient.name, availableItems)) {
          matchingIngredients.push(ingredient.name);
        } else {
          missingIngredients.push(ingredient.name);
        }
      });

      const matchPercentage =
        (matchingIngredients.length / totalIngredients) * 100;

      return {
        recipe,
        match_percentage: Math.round(matchPercentage * 100) / 100,
        matching_ingredients: matchingIngredients,
        missing_ingredients: missingIngredients,
      };
    })
    .filter((match): match is RecipeMatch => match !== null)
    .sort((a, b) => {
      if (a.match_percentage === b.match_percentage) {
        return (
          (a.recipe.recipe_data.ingredients as unknown[]).length -
          (b.recipe.recipe_data.ingredients as unknown[]).length
        );
      }
      return b.match_percentage - a.match_percentage;
    })
    .slice(0, limit);

  return matches;
}
