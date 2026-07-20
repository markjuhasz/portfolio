import type { PantryItem } from '@/lib/types/database';

function nutriLetterFromField(value: string | null | undefined): string | null {
  if (value == null || value === '') return null;
  const c = String(value).trim().charAt(0).toLowerCase();
  if ('abcde'.includes(c)) return c.toUpperCase();
  return null;
}

/** Pantry row: OFF-linked `health_score`, else catalog `ingredient_nutriscore_grade`. */
export function effectiveNutriLetter(item: PantryItem): string | null {
  return (
    nutriLetterFromField(item.health_score) ??
    nutriLetterFromField(item.ingredient_nutriscore_grade)
  );
}

export function isLowNutriLetter(letter: string | null): boolean {
  return letter === 'D' || letter === 'E';
}
