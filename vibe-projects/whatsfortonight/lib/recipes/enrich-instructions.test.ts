import { describe, expect, it } from 'vitest';
import { enrichInstructionTextWithIngredients } from './enrich-instructions';
import type { Ingredient } from '@/lib/types/recipe';

describe('enrichInstructionTextWithIngredients', () => {
  const ings: Ingredient[] = [
    { id: '1', name: 'flour', quantity: 200, unit: 'g', notes: null, group: null },
    { id: '2', name: 'salt', quantity: 5, unit: 'g', notes: null, group: null },
  ];

  it('prefixes bare ingredient names with quantities', () => {
    const out = enrichInstructionTextWithIngredients(
      'Season the flour with salt.',
      ings
    );
    expect(out).toContain('200 g flour');
    expect(out).toContain('5 g salt');
  });

  it('does not double-prefix when amount already precedes the ingredient', () => {
    const out = enrichInstructionTextWithIngredients('Mix 200 g flour until smooth.', ings);
    expect(out).toBe('Mix 200 g flour until smooth.');
  });
});
