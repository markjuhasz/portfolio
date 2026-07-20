'use client';

import RecipeDetail from '@/components/RecipeDetail';
import { portfolioDemoRecipe } from '@/lib/demo/portfolio-recipe';

export default function PortfolioRecipeDemoPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 py-6">
      <RecipeDetail recipe={portfolioDemoRecipe} canManageRecipe={false} />
    </div>
  );
}
