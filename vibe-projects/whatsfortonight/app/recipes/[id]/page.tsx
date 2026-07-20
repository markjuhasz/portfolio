import { sql } from '@/lib/db';
import { Recipe } from '@/lib/types/recipe';
import RecipeDetail from '@/components/RecipeDetail';
import { notFound } from 'next/navigation';
import RecipeBackButton from '@/components/recipe/RecipeBackButton';
import { getSessionUser } from '@/lib/auth/session';
import {
  isDatabaseRecipeId,
  loadRecipeByCompositeExternalId,
} from '@/lib/recipes/external-id';

interface RecipePageProps {
  params: Promise<{ id: string }>;
}

export default async function RecipePage({ params }: RecipePageProps) {
  const { id: rawId } = await params;
  const id = decodeURIComponent(rawId);

  let recipe: Recipe | null = null;

  if (isDatabaseRecipeId(id)) {
    const rows = await sql`
      SELECT * FROM public.recipes WHERE id = ${id}::uuid LIMIT 1
    `;
    recipe = rows.length ? (rows[0] as Recipe) : null;
  } else {
    recipe = await loadRecipeByCompositeExternalId(id);
  }

  if (!recipe) {
    notFound();
  }
  const currentUser = await getSessionUser();
  // Temporary admin-style behavior: any signed-in user can manage recipe actions.
  const canManageRecipe = Boolean(currentUser?.id);

  return (
    <div className="min-h-0 bg-paper">
      <div className="max-w-4xl mx-auto px-4 py-8">
        <RecipeBackButton />
        <RecipeDetail recipe={recipe} canManageRecipe={canManageRecipe} />
      </div>
    </div>
  );
}
