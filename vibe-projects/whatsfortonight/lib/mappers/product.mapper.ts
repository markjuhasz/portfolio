import type { HealthSummary, NormalizedProduct } from '@/lib/schemas/product.schema';

function normalizeNutriscore(grade: unknown): string | null {
  if (typeof grade !== 'string' || !grade.trim()) return null;
  const g = grade.trim().toLowerCase();
  if (/^[a-e]$/i.test(g)) return g.toUpperCase();
  return null;
}

export function mapOpenFoodFactsProductV2(
  barcode: string,
  payload: Record<string, unknown>
): NormalizedProduct | null {
  const product = payload.product as Record<string, unknown> | undefined;
  if (!product) return null;

  const nutriments = (product.nutriments as Record<string, unknown>) || {};
  const additivesTags = (product.additives_tags as string[]) || [];
  const allergensTags = (product.allergens_tags as string[]) || [];
  const countriesTags = (product.countries_tags as string[]) || [];

  const nutriscore =
    normalizeNutriscore(product.nutrition_grade_fr) ||
    normalizeNutriscore(product.nutriscore_grade) ||
    normalizeNutriscore(
      (product.nutriscore as Record<string, unknown> | undefined)?.grade
    );

  const novaRaw =
    product.nova_group ??
    (product as Record<string, unknown>).nova_groups_tags;
  let novaGroup: number | null = null;
  if (typeof novaRaw === 'string' && /^\d+$/.test(novaRaw)) {
    novaGroup = parseInt(novaRaw, 10);
  } else if (typeof novaRaw === 'number' && Number.isFinite(novaRaw)) {
    novaGroup = Math.round(novaRaw);
  }

  const name =
    (typeof product.product_name === 'string' && product.product_name.trim()) ||
    (typeof product.generic_name === 'string' && product.generic_name.trim()) ||
    'Unknown product';

  const brand =
    typeof product.brands === 'string' && product.brands.trim()
      ? product.brands.split(',')[0].trim()
      : null;

  const quantity =
    typeof product.quantity === 'string' ? product.quantity : null;

  const imageUrl =
    typeof product.image_url === 'string'
      ? product.image_url
      : typeof product.image_front_url === 'string'
        ? product.image_front_url
        : null;

  const ingredientsText =
    typeof product.ingredients_text === 'string'
      ? product.ingredients_text
      : null;

  const health_summary = buildHealthSummary({
    name,
    nutriscore_grade: nutriscore,
    nova_group: novaGroup,
    additives_tags: additivesTags,
    allergens_tags: allergensTags,
    nutriments,
    ingredients_text: ingredientsText,
  });

  return {
    ean: barcode.replace(/\D/g, ''),
    name,
    brand,
    quantity,
    image_url: imageUrl,
    ingredients_text: ingredientsText,
    nutriments_json: nutriments,
    nutriscore_grade: nutriscore,
    nova_group: novaGroup,
    additives_tags: additivesTags,
    allergens_tags: allergensTags,
    countries_tags: countriesTags,
    ecoscore_grade:
      typeof product.ecoscore_grade === 'string'
        ? product.ecoscore_grade
        : null,
    health_summary,
    raw_source: 'openfoodfacts',
  };
}

export function buildHealthSummary(input: {
  name: string;
  nutriscore_grade: string | null;
  nova_group: number | null;
  additives_tags: string[];
  allergens_tags: string[];
  nutriments: Record<string, unknown>;
  ingredients_text: string | null;
}): HealthSummary {
  const warnings: string[] = [];
  const positives: string[] = [];

  if (input.nutriscore_grade) {
    const g = input.nutriscore_grade.toUpperCase();
    if (g === 'A' || g === 'B') {
      positives.push(`Nutri-Score ${g}`);
    } else if (g === 'D' || g === 'E') {
      warnings.push(`Nutri-Score ${g} — consider alternatives if you want lighter options`);
    }
  }

  const sugars = input.nutriments.sugars_100g;
  if (typeof sugars === 'number' && sugars > 15) {
    warnings.push('Relatively high sugar per 100g');
  } else if (typeof sugars === 'number' && sugars <= 5) {
    positives.push('Low sugar per 100g');
  }

  const satFat = input.nutriments['saturated-fat_100g'];
  if (typeof satFat === 'number' && satFat > 5) {
    warnings.push('Higher saturated fat per 100g');
  }

  if (input.additives_tags.length > 0) {
    warnings.push(
      `Contains ${input.additives_tags.length} listed additive${input.additives_tags.length === 1 ? '' : 's'}`
    );
  }

  if (input.allergens_tags.length > 0) {
    warnings.push(
      `Allergens: ${input.allergens_tags.slice(0, 5).map((t) => t.replace(/^en:/, '')).join(', ')}`
    );
  }

  if (input.nova_group === 4) {
    warnings.push('NOVA 4 — ultra-processed; fine occasionally, balance with whole foods');
  } else if (input.nova_group === 1) {
    positives.push('Unprocessed or minimally processed (NOVA 1)');
  }

  let headline = 'Everyday option';
  if (positives.length && !warnings.length) {
    headline = 'Good everyday option';
  } else if (warnings.length > positives.length) {
    headline = 'Worth reading the label';
  } else if (positives.length) {
    headline = 'Balanced choice for most diets';
  }

  return {
    nutriscore_grade: input.nutriscore_grade,
    nova_group: input.nova_group,
    additives_count: input.additives_tags.length,
    allergen_flags: input.allergens_tags.map((t) => t.replace(/^en:/, '')),
    headline,
    warnings,
    positives,
  };
}
