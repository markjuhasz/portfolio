import { describe, expect, it } from 'vitest';
import {
  computeRecipeStorageGaps,
  ingredientCoveredByStorageLabels,
} from './recipe-storage-gaps';

describe('computeRecipeStorageGaps (measurement-aware)', () => {
  it('compares gram recipe to gram pantry reliably', () => {
    const rows = computeRecipeStorageGaps(
      [
        {
          id: '1',
          name: 'All-purpose flour',
          quantity: 254.4,
          unit: 'g',
        },
      ],
      [
        {
          label: 'All-purpose flour',
          quantity: 1000,
          unit: 'g',
          source: 'pantry',
        },
      ]
    );
    expect(rows[0].matched).toBe(true);
    expect(rows[0].quantity_compare_unreliable).toBe(false);
    expect(rows[0].have_in_recipe_unit).toBeCloseTo(1000, 0);
    expect(rows[0].shopping_quantity).toBe(0);
  });

  it('converts cup recipe need against gram pantry for flour', () => {
    const rows = computeRecipeStorageGaps(
      [
        {
          id: '1',
          name: 'all-purpose flour',
          quantity: 2,
          unit: 'cup',
        },
      ],
      [
        {
          label: 'All-purpose flour',
          quantity: 1000,
          unit: 'g',
          source: 'pantry',
        },
      ]
    );
    expect(rows[0].matched).toBe(true);
    expect(rows[0].quantity_compare_unreliable).toBe(false);
    expect(rows[0].have_in_recipe_unit).not.toBeNull();
    expect(rows[0].shopping_quantity).toBeLessThan(0.5);
  });

  it('matches generic flour to all-purpose flour in storage', () => {
    const rows = computeRecipeStorageGaps(
      [
        {
          id: '1',
          name: 'flour',
          quantity: 200,
          unit: 'g',
        },
      ],
      [
        {
          label: 'All-purpose flour',
          quantity: 1000,
          unit: 'g',
          source: 'pantry',
        },
      ]
    );

    expect(rows[0].matched).toBe(true);
    expect(rows[0].shopping_quantity).toBe(0);
  });

  it('requires both salt and pepper when recipe has a combined ingredient line', () => {
    expect(ingredientCoveredByStorageLabels('salt and pepper', ['salt'])).toBe(false);
    expect(ingredientCoveredByStorageLabels('salt and pepper', ['salt', 'black pepper'])).toBe(true);

    const rows = computeRecipeStorageGaps(
      [
        {
          id: '1',
          name: 'salt and pepper',
          quantity: 1,
          unit: 'to taste',
        },
      ],
      [
        {
          label: 'salt',
          quantity: 1,
          unit: 'kg',
          source: 'pantry',
        },
        {
          label: 'black pepper',
          quantity: 50,
          unit: 'g',
          source: 'pantry',
        },
      ]
    );

    expect(rows[0].matched).toBe(true);
    expect(rows[0].shopping_quantity).toBe(0);
  });

  it('does not count partial pantry quantities as fully covered', () => {
    const rows = computeRecipeStorageGaps(
      [
        {
          id: '1',
          name: 'all-purpose flour',
          quantity: 1000,
          unit: 'g',
        },
      ],
      [
        {
          label: 'flour',
          quantity: 250,
          unit: 'g',
          source: 'pantry',
        },
      ]
    );

    expect(rows[0].matched).toBe(true);
    expect(rows[0].shopping_quantity).toBe(750);
  });
});
