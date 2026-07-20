/**
 * Bilingual labels for per–100 g/ml nutrient rows (HU storefront ↔ EN detail).
 */
export type NutrientKey =
  | 'energy_kj'
  | 'energy_kcal'
  | 'fat_g'
  | 'saturated_fat_g'
  | 'carbs_g'
  | 'sugar_g'
  | 'fiber_g'
  | 'protein_g'
  | 'salt_g';

export const NUTRIENT_ROW_I18N: Record<
  NutrientKey,
  { en: string; hu: string; unit: string }
> = {
  energy_kj: { en: 'Energy (kJ)', hu: 'Energia (kJ)', unit: '' },
  energy_kcal: { en: 'Energy (kcal)', hu: 'kcal', unit: '' },
  fat_g: { en: 'Fat', hu: 'Zsír', unit: 'g' },
  saturated_fat_g: {
    en: 'of which saturates',
    hu: 'amelyből telített zsírsavak',
    unit: 'g',
  },
  carbs_g: { en: 'Carbohydrate', hu: 'Szénhidrát', unit: 'g' },
  sugar_g: {
    en: 'of which sugars',
    hu: 'amelyből cukrok',
    unit: 'g',
  },
  fiber_g: { en: 'Fibre', hu: 'Rost', unit: 'g' },
  protein_g: { en: 'Protein', hu: 'Fehérje', unit: 'g' },
  salt_g: { en: 'Salt', hu: 'Só', unit: 'g' },
};

export const NUTRIENT_ROW_ORDER: NutrientKey[] = [
  'energy_kj',
  'energy_kcal',
  'fat_g',
  'saturated_fat_g',
  'carbs_g',
  'sugar_g',
  'fiber_g',
  'protein_g',
  'salt_g',
];
