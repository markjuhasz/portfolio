import { z } from 'zod';

const numberWithDefault = (fallback: number) =>
  z.number().nullish().transform((value) => value ?? fallback);

const stringWithDefault = (fallback: string) =>
  z.string().nullish().transform((value) => value ?? fallback);

/** Shared Zod schema for Groq / manual recipe JSON (matches ProcessedRecipeInput shape). */
export const processedRecipeInputSchema = z.object({
  title: z.string().min(1, 'Title is required'),
  description: z.string().default(''),
  baseServings: z.number().int().positive().default(4),
  prepTime: z.number().int().positive().default(1),
  cookTime: z.number().int().positive().default(1),
  difficulty: z.enum(['easy', 'medium', 'hard']).default('medium'),
  cuisine: z.string().default(''),
  category: z.string().default(''),
  ingredients: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      quantity: numberWithDefault(1),
      unit: stringWithDefault(''),
      notes: z.string().nullable().optional(),
      group: z.string().nullable().optional(),
    })
  ),
  instructions: z.object({
    detailed: z.array(
      z.object({
        step: z.number(),
        text: z.string(),
        ingredients: z.array(z.string()),
        quantities: z
          .record(
            z.string(),
            z.object({
              quantity: numberWithDefault(0),
              unit: stringWithDefault(''),
            })
          )
          .optional(),
        duration: z.number().nullable().optional(),
      })
    ),
    shortened: z.array(
      z.object({
        step: z.number(),
        text: z.string(),
        ingredients: z.array(z.string()),
        quantities: z
          .record(
            z.string(),
            z.object({
              quantity: numberWithDefault(0),
              unit: stringWithDefault(''),
            })
          )
          .optional(),
      })
    ),
  }),
  nutrition: z
    .object({
      perServing: z.object({
        calories: numberWithDefault(0),
        protein: numberWithDefault(0),
        carbs: numberWithDefault(0),
        fat: numberWithDefault(0),
        sugarG: z.number().nullish().optional(),
        fiberG: z.number().nullish().optional(),
        sodiumMg: z.number().nullish().optional(),
        potassiumMg: z.number().nullish().optional(),
        cholesterolMg: z.number().nullish().optional(),
      }),
      meta: z
        .object({
          source: z.enum(['llm', 'apininjas', 'external-provider', 'manual', 'estimated']).optional(),
          method: z.enum(['nutrition', 'nutritionitem', 'mixed', 'ingredient-estimate']).optional(),
          confidence: z.enum(['low', 'medium', 'high']).optional(),
          ingredientCountAnalyzed: z.number().int().nonnegative().optional(),
          ingredientCountTotal: z.number().int().nonnegative().optional(),
          missingIngredients: z.array(z.string()).optional(),
          enrichedAt: z.string().optional(),
          cacheHitCount: z.number().int().nonnegative().optional(),
          isEstimated: z.boolean().optional(),
          coverageRatio: z.number().min(0).max(1).optional(),
        })
        .nullable()
        .optional(),
      ingredientBreakdown: z
        .array(
          z.object({
            ingredientId: z.string(),
            ingredientName: z.string(),
            query: z.string(),
            quantityText: z.string(),
            source: z.literal('apininjas'),
            method: z.enum(['nutrition', 'nutritionitem']),
            success: z.boolean(),
            confidence: z.enum(['low', 'medium', 'high']),
            notes: z.string().nullable().optional(),
            analysis: z.object({
              servingSizeG: z.number().nullable().optional(),
              calories: z.number().nullable().optional(),
              protein: z.number().nullable().optional(),
              carbs: z.number().nullable().optional(),
              fat: z.number().nullable().optional(),
              sugarG: z.number().nullable().optional(),
              fiberG: z.number().nullable().optional(),
              sodiumMg: z.number().nullable().optional(),
              potassiumMg: z.number().nullable().optional(),
              cholesterolMg: z.number().nullable().optional(),
            }),
          })
        )
        .optional(),
    })
    .default({
      perServing: {
        calories: 0,
        protein: 0,
        carbs: 0,
        fat: 0,
      },
    }),
});

export type ParsedRecipeJson = z.infer<typeof processedRecipeInputSchema>;
