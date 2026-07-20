import { describe, expect, it } from 'vitest';
import {
  countValidIngredientNames,
  ingredientsMeetDiscoveryQuality,
  processedRecipeMeetsDiscoveryQuality,
} from '@/lib/discover/quality';

describe('discover quality contract', () => {
  it('counts only trimmed ingredient names', () => {
    expect(
      countValidIngredientNames([
        { name: 'Chicken' },
        { name: '  ' },
        { name: 'Rice' },
        { name: '' },
        { name: 'Spinach' },
      ])
    ).toBe(3);
  });

  it('requires at least three valid ingredients for discovery', () => {
    expect(
      ingredientsMeetDiscoveryQuality([{ name: 'Chicken' }, { name: 'Rice' }])
    ).toBe(false);
    expect(
      ingredientsMeetDiscoveryQuality([
        { name: 'Chicken' },
        { name: 'Rice' },
        { name: 'Spinach' },
      ])
    ).toBe(true);
  });

  it('applies the same rule to processed recipes', () => {
    expect(
      processedRecipeMeetsDiscoveryQuality({
        title: 'Quick bowl',
        description: 'Protein-forward dinner',
        baseServings: 2,
        prepTime: 10,
        cookTime: 12,
        difficulty: 'easy',
        cuisine: 'fusion',
        category: 'dinner',
        ingredients: [
          { id: '1', name: 'Chicken', quantity: 1, unit: 'item' },
          { id: '2', name: 'Rice', quantity: 200, unit: 'g' },
          { id: '3', name: 'Spinach', quantity: 100, unit: 'g' },
        ],
        instructions: { detailed: [], shortened: [] },
        nutrition: { perServing: { calories: 550, protein: 35, carbs: 42, fat: 16 } },
      })
    ).toBe(true);
  });
});
