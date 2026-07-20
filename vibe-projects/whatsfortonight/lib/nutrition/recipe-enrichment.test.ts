import { describe, expect, it } from 'vitest';

import {
  buildQuantityText,
  summarizeNutritionHits,
} from '@/lib/nutrition/api-ninjas-helpers';
import {
  buildNutritionEstimateFromBreakdown,
  shouldEstimateNutrition,
} from '@/lib/nutrition/recipe-nutrition-estimation';

describe('recipe nutrition enrichment helpers', () => {
  it('formats quantities for API Ninjas nutrition lookups', () => {
    expect(buildQuantityText(100, 'g')).toBe('100g');
    expect(buildQuantityText(2, 'tbsp')).toBe('2 tbsp');
    expect(buildQuantityText(0.5, 'cup')).toBe('0.5 cup');
    expect(buildQuantityText(1, '')).toBe('1');
  });

  it('sums nutrition hits into one macro summary', () => {
    const summary = summarizeNutritionHits([
      {
        serving_size_g: 100,
        calories: 165,
        protein_g: 31,
        fat_total_g: 3.6,
        carbohydrates_total_g: 0,
        sodium_mg: 74,
      },
      {
        serving_size_g: 50,
        calories: 12,
        protein_g: 1.1,
        fat_total_g: 0.2,
        carbohydrates_total_g: 2.3,
        fiber_g: 1.1,
        sugar_g: 1.4,
      },
    ]);

    expect(summary.servingSizeG).toBe(150);
    expect(summary.calories).toBe(177);
    expect(summary.protein).toBeCloseTo(32.1, 5);
    expect(summary.fat).toBeCloseTo(3.8, 5);
    expect(summary.carbs).toBeCloseTo(2.3, 5);
    expect(summary.sodiumMg).toBe(74);
    expect(summary.fiberG).toBeCloseTo(1.1, 5);
    expect(summary.sugarG).toBeCloseTo(1.4, 5);
  });

  it('builds per-serving estimate and metadata from ingredient breakdown', () => {
    const estimate = buildNutritionEstimateFromBreakdown({
      breakdown: [
        {
          ingredientId: 'ing-1',
          ingredientName: 'Chicken breast',
          query: '200g chicken breast',
          quantityText: '200g',
          source: 'apininjas',
          method: 'nutritionitem',
          success: true,
          confidence: 'high',
          analysis: {
            calories: 330,
            protein: 62,
            carbs: 0,
            fat: 7.2,
            sugarG: 0,
            fiberG: 0,
            sodiumMg: 148,
          },
        },
        {
          ingredientId: 'ing-2',
          ingredientName: 'Rice',
          query: '1 cup rice',
          quantityText: '1 cup',
          source: 'apininjas',
          method: 'nutrition',
          success: true,
          confidence: 'medium',
          analysis: {
            calories: 206,
            protein: 4.3,
            carbs: 45,
            fat: 0.4,
            sugarG: 0.1,
            fiberG: 0.6,
            sodiumMg: 2,
          },
        },
      ],
      ingredientCountTotal: 2,
      servings: 2,
      estimated: true,
      cacheHitCount: 1,
    });

    expect(estimate).not.toBeNull();
    expect(estimate?.perServing.calories).toBe(268);
    expect(estimate?.perServing.protein).toBeCloseTo(33.2, 1);
    expect(estimate?.perServing.carbs).toBeCloseTo(22.5, 1);
    expect(estimate?.meta?.source).toBe('estimated');
    expect(estimate?.meta?.method).toBe('ingredient-estimate');
    expect(estimate?.meta?.isEstimated).toBe(true);
    expect(estimate?.meta?.coverageRatio).toBe(1);
  });

  it('detects whether a recipe still needs estimated nutrition', () => {
    expect(
      shouldEstimateNutrition({
        title: 'Example',
        description: '',
        baseServings: 2,
        prepTime: 10,
        cookTime: 10,
        difficulty: 'easy',
        cuisine: '',
        category: '',
        ingredients: [{ id: 'ing-1', name: 'Egg', quantity: 2, unit: 'item' }],
        instructions: { detailed: [], shortened: [] },
        nutrition: { perServing: { calories: 0, protein: 0, carbs: 0, fat: 0 } },
      })
    ).toBe(true);

    expect(
      shouldEstimateNutrition({
        title: 'Example',
        description: '',
        baseServings: 2,
        prepTime: 10,
        cookTime: 10,
        difficulty: 'easy',
        cuisine: '',
        category: '',
        ingredients: [{ id: 'ing-1', name: 'Egg', quantity: 2, unit: 'item' }],
        instructions: { detailed: [], shortened: [] },
        nutrition: { perServing: { calories: 420, protein: 24, carbs: 12, fat: 18 } },
      })
    ).toBe(false);
  });
});
