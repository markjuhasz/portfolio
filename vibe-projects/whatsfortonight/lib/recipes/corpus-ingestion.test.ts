import { beforeAll, describe, expect, it } from 'vitest';
import { processedRecipeInputSchema } from '@/lib/schemas/processed-recipe-input';
import type { ExternalRecipe } from '@/lib/types/external-recipe';
import type { ProcessedRecipeInput } from '@/lib/types/recipe';
import type * as CorpusIngestion from './corpus-ingestion';

const externalRecipe: ExternalRecipe = {
  id: 'abc-123',
  provider: 'spoonacular',
  title: 'Best Tomato Pasta!',
  image: 'https://img.example/pasta.jpg',
  sourceUrl: 'https://www.example.com/recipes/best-tomato-pasta?ref=feed',
};

const processedRecipe: ProcessedRecipeInput = {
  title: 'Best Tomato Pasta',
  description: 'A simple dinner.',
  baseServings: 4,
  prepTime: 10,
  cookTime: 20,
  difficulty: 'easy',
  cuisine: 'Italian',
  category: 'Dinner',
  ingredients: [
    { id: 'ing-1', name: 'Pasta', quantity: 200, unit: 'g', notes: null, group: null },
    { id: 'ing-2', name: 'Tomato', quantity: 300, unit: 'g', notes: null, group: null },
    { id: 'ing-3', name: 'Garlic', quantity: 2, unit: 'clove', notes: null, group: null },
  ],
  instructions: {
    detailed: [
      {
        step: 1,
        text: 'Boil the pasta and simmer the tomato sauce with garlic.',
        ingredients: ['ing-1', 'ing-2', 'ing-3'],
        duration: null,
      },
    ],
    shortened: [
      {
        step: 1,
        text: 'Boil pasta and simmer sauce.',
        ingredients: ['ing-1', 'ing-2', 'ing-3'],
      },
    ],
  },
  nutrition: {
    perServing: {
      calories: 320,
      protein: 12,
      carbs: 52,
      fat: 7,
    },
  },
};

describe('corpus ingestion helpers', () => {
  let helpers: typeof CorpusIngestion;

  beforeAll(async () => {
    process.env.DATABASE_URL ??= 'postgresql://user:pass@localhost/db';
    helpers = await import('./corpus-ingestion');
  });

  it('normalizes dedupe text for title and URL comparisons', () => {
    expect(helpers.normalizeDedupeText(' HTTPS://www.Example.com/Foo--Bar/?x=1 ')).toBe(
      'example com foo bar x 1'
    );
    expect(helpers.buildCandidateDedupe(externalRecipe)).toEqual({
      providerKey: 'spoonacular:abc-123',
      sourceUrlKey: 'example com recipes best tomato pasta ref feed',
      titleKey: 'best tomato pasta',
    });
  });

  it('classifies terminal item statuses without making failures unretryable', () => {
    expect(helpers.isTerminalIngestionStatus('inserted')).toBe(true);
    expect(helpers.isTerminalIngestionStatus('duplicate')).toBe(true);
    expect(helpers.isTerminalIngestionStatus('skipped')).toBe(true);
    expect(helpers.isTerminalIngestionStatus('dry_run')).toBe(true);
    expect(helpers.isTerminalIngestionStatus('failed')).toBe(false);
    expect(helpers.isTerminalIngestionStatus('pending')).toBe(false);
  });

  it('rejects placeholder-only instructions', () => {
    expect(helpers.hasMeaningfulInstructions(processedRecipe)).toBe(true);
    expect(
      helpers.hasMeaningfulInstructions({
        ...processedRecipe,
        instructions: {
          detailed: [
            {
              step: 1,
              text: 'Follow the recipe instructions from the source.',
              ingredients: [],
              duration: null,
            },
          ],
          shortened: [],
        },
      })
    ).toBe(false);
  });

  it('normalizes provider data into a schema-valid recipe payload', () => {
    const normalized = helpers.normalizeProcessedRecipe({
      ...processedRecipe,
      prepTime: 0,
      cookTime: 0,
      baseServings: 0,
    });
    const parsed = processedRecipeInputSchema.safeParse(normalized);
    expect(parsed.success).toBe(true);
    expect(normalized.prepTime).toBe(1);
    expect(normalized.cookTime).toBe(1);
    expect(normalized.baseServings).toBe(4);

    const payload = helpers.buildRecipeInsertPayload(externalRecipe, normalized);
    expect(payload).toMatchObject({
      title: 'Best Tomato Pasta',
      imageUrl: 'https://img.example/pasta.jpg',
      sourceProvider: 'spoonacular',
      sourceId: 'abc-123',
      baseServings: 4,
    });
    expect(JSON.parse(payload.recipeDataJson)).toMatchObject({
      ingredients: normalized.ingredients,
      nutrition: normalized.nutrition,
    });
  });
});

