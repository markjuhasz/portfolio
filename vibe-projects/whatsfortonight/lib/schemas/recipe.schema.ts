import { z } from 'zod';

/** Normalized recipe from any external provider before mapping to app ExternalRecipe. */
export const normalizedExternalRecipeSchema = z.object({
  external_source: z.enum([
    'themealdb',
    'spoonacular',
    'edamam',
    'recipepuppy',
    'dummyjson',
    'apininjas',
  ]),
  external_id: z.string(),
  title: z.string(),
  description: z.string().optional(),
  image_url: z.string().nullable().optional(),
  cuisine: z.string().optional(),
  category: z.string().optional(),
  instructions_text: z.string().optional(),
  source_url: z.string().optional(),
  youtube_url: z.string().optional(),
  ingredients: z
    .array(
      z.object({
        name: z.string(),
        amount: z.number().optional(),
        unit: z.string().optional(),
      })
    )
    .optional(),
  instruction_lines: z.array(z.string()).optional(),
  prep_time_min: z.number().optional(),
  cook_time_min: z.number().optional(),
  servings: z.number().optional(),
  nutrition: z
    .object({
      calories: z.number().optional(),
      protein: z.number().optional(),
      carbs: z.number().optional(),
      fat: z.number().optional(),
    })
    .optional(),
  attribution_note: z.string().optional(),
});

export type NormalizedExternalRecipe = z.infer<typeof normalizedExternalRecipeSchema>;
