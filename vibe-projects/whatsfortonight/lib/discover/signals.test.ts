import { describe, expect, it } from 'vitest';
import { buildDiscoverAugmentation } from '@/lib/discover/signals';

describe('buildDiscoverAugmentation', () => {
  it('adds pantry, store, and health signals to a recipe', () => {
    const augmentation = buildDiscoverAugmentation({
      recipeData: {
        ingredients: [
          { id: '1', name: 'Chicken breast', quantity: 1, unit: 'item' },
          { id: '2', name: 'Spinach', quantity: 120, unit: 'g' },
          { id: '3', name: 'Greek yogurt', quantity: 100, unit: 'g' },
        ],
        instructions: { detailed: [], shortened: [] },
        nutrition: {
          perServing: { calories: 520, protein: 34, carbs: 18, fat: 16 },
          meta: { source: 'estimated', isEstimated: true },
        },
      },
      pantryNames: ['chicken breast', 'spinach'],
      storeNames: ['greek yogurt'],
      mealKcalTarget: 550,
    });

    expect(augmentation.pantry_matched_count).toBe(2);
    expect(augmentation.missing_ingredient_count).toBe(1);
    expect(augmentation.all_missing_available_at_store).toBe(true);
    expect(augmentation.health_score).toBeGreaterThan(70);
    expect(augmentation.health_label).toBe('higher_protein');
    expect(augmentation.calories_estimated).toBe(true);
    expect(augmentation.dietary_flags?.gluten_free).toBe(true);
    expect(augmentation.dietary_flags?.dairy_free).toBe(false);
  });
});
