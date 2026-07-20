import { beforeAll, describe, expect, it } from 'vitest';
import type * as ApiNinjas from './api-ninjas';

describe('API Ninjas recipe mapping', () => {
  let apiNinjas: typeof ApiNinjas;

  beforeAll(async () => {
    process.env.DATABASE_URL ??= 'postgresql://user:pass@localhost/db';
    apiNinjas = await import('./api-ninjas');
  });

  it('maps array instructions and structured ingredients', () => {
    const recipe = apiNinjas.rowToExternalRecipe({
      title: 'Toss Fried Vegetarian Dinner',
      servings: '2 Servings',
      ingredients: [
        { name: 'Olive oil', unit: 'tablespoon', quantity: 2 },
        { name: 'Maui onion; sliced', unit: 'unit', quantity: 1 },
      ],
      instructions: [
        '1. Heat a wok over high heat.',
        'Add noodles and toss until heated through.',
      ],
    });

    expect(recipe.instructions).toEqual([
      'Heat a wok over high heat.',
      'Add noodles and toss until heated through.',
    ]);
    expect(recipe.ingredients).toEqual([
      { name: 'Olive oil', unit: 'tablespoon', amount: 2 },
      { name: 'Maui onion; sliced', unit: 'unit', amount: 1 },
    ]);
    expect(recipe.servings).toBe(2);
  });

  it('still maps newline-separated instruction strings', () => {
    expect(apiNinjas.instructionsToLines('1. Mix ingredients\n2) Bake until set')).toEqual([
      'Mix ingredients',
      'Bake until set',
    ]);
  });
});

