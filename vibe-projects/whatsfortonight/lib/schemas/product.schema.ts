import { z } from 'zod';

export const healthSummarySchema = z.object({
  nutriscore_grade: z.string().nullable(),
  nova_group: z.number().int().min(1).max(4).nullable(),
  additives_count: z.number().int().nonnegative(),
  allergen_flags: z.array(z.string()),
  headline: z.string(),
  warnings: z.array(z.string()),
  positives: z.array(z.string()),
});

export type HealthSummary = z.infer<typeof healthSummarySchema>;

export const normalizedProductSchema = z.object({
  ean: z.string(),
  name: z.string(),
  brand: z.string().nullable(),
  quantity: z.string().nullable(),
  image_url: z.string().nullable(),
  ingredients_text: z.string().nullable(),
  ingredients_normalized: z.array(z.string()).optional(),
  nutriments_json: z.record(z.string(), z.any()).optional(),
  nutriscore_grade: z.string().nullable(),
  nova_group: z.number().int().nullable(),
  additives_tags: z.array(z.string()),
  allergens_tags: z.array(z.string()),
  countries_tags: z.array(z.string()).optional(),
  ecoscore_grade: z.string().nullable().optional(),
  health_summary: healthSummarySchema,
  raw_source: z.enum(['openfoodfacts']),
});

export type NormalizedProduct = z.infer<typeof normalizedProductSchema>;
