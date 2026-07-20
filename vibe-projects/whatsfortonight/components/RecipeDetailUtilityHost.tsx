'use client';

import { useEffect, useMemo, useRef } from 'react';
import type { Ingredient } from '@/lib/types/recipe';
import { useShell } from '@/lib/shell/context';
import { useRecipeIngredientShopBridge } from '@/components/recipe/RecipeIngredientShopBridge';
import RecipeShoppingPanel from '@/components/shell/RecipeShoppingPanel';

type Props = {
  recipeId: string;
  ingredients: Ingredient[];
};

export default function RecipeDetailUtilityHost({ recipeId, ingredients }: Props) {
  const { setUtility } = useShell();
  const { beginRecipeSession, endRecipeSession } = useRecipeIngredientShopBridge();
  const ingredientsRef = useRef(ingredients);
  ingredientsRef.current = ingredients;

  const ingKey = useMemo(
    () =>
      JSON.stringify(
        ingredients.map((i) => ({
          id: i.id,
          name: i.name,
          quantity: i.quantity,
          unit: i.unit ?? '',
        }))
      ),
    [ingredients]
  );

  useEffect(() => {
    beginRecipeSession(recipeId);
    setUtility(
      <RecipeShoppingPanel
        recipeId={recipeId}
        ingredients={ingredientsRef.current}
      />
    );
    return () => {
      endRecipeSession();
      setUtility(null);
    };
  }, [beginRecipeSession, endRecipeSession, setUtility, recipeId, ingKey]);

  return null;
}
