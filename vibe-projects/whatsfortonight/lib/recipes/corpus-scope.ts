export const DEFAULT_PRIMARY_CORPUS_SOURCES = [
  'bbc-goodfood',
  'epicurious-13k',
  'streetkitchen',
] as const;
export type PrimaryCorpusSource = (typeof DEFAULT_PRIMARY_CORPUS_SOURCES)[number];

export type RecipeSourceScope =
  | 'default'
  | 'all'
  | 'bbc-goodfood'
  | 'epicurious-13k'
  | 'streetkitchen';

export function parseRecipeSourceScope(value: string | null | undefined): RecipeSourceScope {
  if (value === 'bbc-goodfood') return 'bbc-goodfood';
  if (value === 'epicurious-13k') return 'epicurious-13k';
  if (value === 'streetkitchen') return 'streetkitchen';
  return value === 'all' ? 'all' : 'default';
}

export function parsePrimarySourceSelections(value: string | null | undefined): PrimaryCorpusSource[] {
  if (!value || !value.trim()) return [...DEFAULT_PRIMARY_CORPUS_SOURCES];
  const selected = value
    .split(',')
    .map((v) => v.trim())
    .filter((v): v is PrimaryCorpusSource =>
      (DEFAULT_PRIMARY_CORPUS_SOURCES as readonly string[]).includes(v)
    );
  return selected.length > 0 ? [...new Set(selected)] : [...DEFAULT_PRIMARY_CORPUS_SOURCES];
}
