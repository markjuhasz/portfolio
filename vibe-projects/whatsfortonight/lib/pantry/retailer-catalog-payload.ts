import { resolveAldiStorefrontUrl } from '@/lib/retail/aldi-storefront-url';
import {
  NUTRIENT_ROW_I18N,
  NUTRIENT_ROW_ORDER,
  type NutrientKey,
} from '@/lib/retail/nutrition-i18n';

export type RetailerCatalogPantryPayload = {
  name_hu: string;
  brand: string | null;
  name_en: string | null;
  storefront_url: string;
  basis: '100g' | '100ml';
  /** Nutri-Score 2023 letter from our DB (label-based computation), a–e */
  nutriscore_grade: 'a' | 'b' | 'c' | 'd' | 'e' | null;
  nutriscore_score: number | null;
  rows: Array<{
    key: NutrientKey;
    label_en: string;
    label_hu: string;
    value: number | null;
    unit: string;
  }>;
} | null;

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Shape joined pantry row fields (rcp_*, rcpn_*, off name) into API payload. */
export function retailerCatalogPantryPayloadFromRow(
  row: Record<string, unknown>
): RetailerCatalogPantryPayload {
  const id = row.rcp_id as string | undefined | null;
  if (!id) return null;

  const nameHu = String(row.rcp_name ?? '').trim() || 'Product';
  const brand = row.rcp_brand ? String(row.rcp_brand).trim() : null;
  const nameEn =
    row.rcp_off_english_name != null && String(row.rcp_off_english_name).trim()
      ? String(row.rcp_off_english_name).trim()
      : null;

  const storefront_url = resolveAldiStorefrontUrl({
    seo_category_slug: row.rcp_seo_category_slug
      ? String(row.rcp_seo_category_slug)
      : null,
    seo_product_slug: row.rcp_seo_product_slug
      ? String(row.rcp_seo_product_slug)
      : null,
    productName: nameHu,
    legacySourceUrl: String(row.rcp_source_url ?? ''),
  });

  const basisRaw = String(row.rcp_nutrition_basis ?? '100g').toLowerCase();
  const basis: '100g' | '100ml' = basisRaw.includes('ml') ? '100ml' : '100g';

  const gradeRaw = row.rcpn_nutriscore_grade
    ? String(row.rcpn_nutriscore_grade).trim().toLowerCase().slice(0, 1)
    : '';
  const nutriscore_grade =
    gradeRaw === 'a' ||
    gradeRaw === 'b' ||
    gradeRaw === 'c' ||
    gradeRaw === 'd' ||
    gradeRaw === 'e'
      ? gradeRaw
      : null;
  const nsScore = num(row.rcpn_nutriscore_score);
  const nutriscore_score =
    nsScore !== null && Number.isFinite(nsScore) ? nsScore : null;

  const values: Record<NutrientKey, number | null> = {
    energy_kj: num(row.rcpn_energy_kj),
    energy_kcal: num(row.rcpn_energy_kcal),
    fat_g: num(row.rcpn_fat),
    saturated_fat_g: num(row.rcpn_saturated_fat),
    carbs_g: num(row.rcpn_carbs),
    sugar_g: num(row.rcpn_sugar),
    fiber_g: num(row.rcpn_fiber),
    protein_g: num(row.rcpn_protein),
    salt_g: num(row.rcpn_salt),
  };

  const rows = NUTRIENT_ROW_ORDER.map((key) => {
    const meta = NUTRIENT_ROW_I18N[key];
    const u = meta.unit;
    const labelEn = u ? `${meta.en} (${u})` : meta.en;
    const labelHu = u ? `${meta.hu} (${u})` : meta.hu;
    return {
      key,
      label_en: labelEn,
      label_hu: labelHu,
      value: values[key],
      unit: u,
    };
  }).filter((r) => r.value !== null);

  if (rows.length === 0) {
    return {
      name_hu: nameHu,
      brand,
      name_en: nameEn,
      storefront_url,
      basis,
      nutriscore_grade,
      nutriscore_score,
      rows: [],
    };
  }

  return {
    name_hu: nameHu,
    brand,
    name_en: nameEn,
    storefront_url,
    basis,
    nutriscore_grade,
    nutriscore_score,
    rows,
  };
}

/** Remove joined rcp_* keys from item object before sending as pi.* subset. */
export function stripRetailerCatalogJoinKeys(
  row: Record<string, unknown>
): Record<string, unknown> {
  const omit = new Set(
    [
      'rcp_id',
      'rcp_name',
      'rcp_brand',
      'rcp_source_url',
      'rcp_seo_category_slug',
      'rcp_seo_product_slug',
      'rcp_nutrition_basis',
      'rcpn_energy_kj',
      'rcpn_energy_kcal',
      'rcpn_fat',
      'rcpn_saturated_fat',
      'rcpn_carbs',
      'rcpn_sugar',
      'rcpn_fiber',
      'rcpn_protein',
      'rcpn_salt',
      'rcp_off_barcode',
      'rcp_off_english_name',
      'rcpn_nutriscore_score',
      'rcpn_nutriscore_grade',
    ]
  );
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (!omit.has(k)) out[k] = v;
  }
  return out;
}
