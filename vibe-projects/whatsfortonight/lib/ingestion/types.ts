import { z } from 'zod';

export const internalCategorySchema = z.enum([
  'produce',
  'dairy',
  'protein',
  'pantry',
  'bakery',
  'frozen',
  'snacks',
  'drinks',
  'other',
]);

export type InternalCategory = z.infer<typeof internalCategorySchema>;

/** Parsed product page before DB normalization. */
export const parsedStorefrontProductSchema = z.object({
  sourceUrl: z.string().url(),
  name: z.string(),
  brand: z.string().nullable().optional(),
  breadcrumbs: z.array(z.string()).default([]),
  categoryLabel: z.string().nullable().optional(),
  priceText: z.string().nullable().optional(),
  promoPriceText: z.string().nullable().optional(),
  currency: z.string().default('HUF'),
  imageUrl: z.string().nullable().optional(),
  packSizeRaw: z.string().nullable().optional(),
  ingredientsText: z.string().nullable().optional(),
  allergenText: z.string().nullable().optional(),
  storageNotes: z.string().nullable().optional(),
  availabilityText: z.string().nullable().optional(),
  nutritionHtmlOrText: z.string().nullable().optional(),
  barcode: z.string().nullable().optional(),
  /** ROKSH CategoryProductList: public PDP path under /termekek/{cat}/{slug} */
  seoCategorySlug: z.string().nullable().optional(),
  seoProductSlug: z.string().nullable().optional(),
});

export type ParsedStorefrontProduct = z.infer<typeof parsedStorefrontProductSchema>;

export const nutritionFactsSchema = z.object({
  energyKj: z.number().nullable().optional(),
  energyKcal: z.number().nullable().optional(),
  fat: z.number().nullable().optional(),
  saturatedFat: z.number().nullable().optional(),
  carbs: z.number().nullable().optional(),
  sugar: z.number().nullable().optional(),
  fiber: z.number().nullable().optional(),
  protein: z.number().nullable().optional(),
  salt: z.number().nullable().optional(),
  basis: z.enum(['100g', '100ml']).default('100g'),
});

export type NutritionFacts = z.infer<typeof nutritionFactsSchema>;
