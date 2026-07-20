import type { MeasurementFamily } from './types';

const VOLUME_KEYS = new Set([
  'ml',
  'l',
  'cl',
  'dl',
  'cup',
  'tbsp',
  'tsp',
  'fl_oz',
  'pt',
  'qt',
  'gal',
]);
const MASS_KEYS = new Set(['g', 'kg', 'oz', 'lb']);

/** Canonical keys for user override map (source unit → preferred display). */
export function canonicalUnitKey(unitRaw: string): string {
  const u = unitRaw.trim().toLowerCase().replace(/\./g, '');
  if (!u) return '';

  const compact = u.replace(/\s+/g, ' ');
  const withoutLeadingQty = compact.replace(/^\d+(?:[.,]\d+)?\s+/, '');
  const base = withoutLeadingQty || compact;

  // Oven / thermometer temperatures (before mass "g" / volume "l")
  if (
    /^°?\s*f$/.test(compact) ||
    /^(deg(?:rees?)?\s*)?fahrenheit$/.test(compact) ||
    /^degrees?\s*f$/.test(compact)
  ) {
    return 'fahrenheit';
  }
  if (
    /^°?\s*c$/.test(compact) ||
    /^(deg(?:rees?)?\s*)?celsius$/.test(compact) ||
    /^degrees?\s*c$/.test(compact)
  ) {
    return 'celsius';
  }

  if (/^fl\s*oz$|^fluid\s*ounces?$/.test(base)) return 'fl_oz';
  if (/^tbsp$|^tablespoons?$/.test(base)) return 'tbsp';
  if (/^tsp$|^teaspoons?$/.test(base)) return 'tsp';
  if (/^cups?$/.test(base)) return 'cup';
  if (/^pints?$|^pt$/.test(base)) return 'pt';
  if (/^quarts?$|^qt$/.test(base)) return 'qt';
  if (/^gallons?$|^gal$/.test(base)) return 'gal';
  if (/^millilit(?:er|re)s?$|^ml$/.test(base)) return 'ml';
  if (/^lit(?:er|re)s?$/.test(base) || /^l$/.test(base)) return 'l';
  if (/^cl$/.test(base)) return 'cl';
  if (/^dl$/.test(base)) return 'dl';
  if (/^kilograms?$|^kg$/.test(base)) return 'kg';
  if (/^grams?$|^g$/.test(base)) return 'g';
  if (/^pounds?$|^lbs?$/.test(base)) return 'lb';
  if (/^ounces?$|^oz$/.test(base)) return 'oz';

  if (/^(?:items?|pieces?|pcs?|pc|each|ea|whole)$/.test(base)) return 'pcs';

  if (
    /^(cloves?|slices?|pinch|dash|bunches?|heads?|stalks?|sprigs?|cans?|bottles?|packages?|boxes?|bags?)$/.test(
      base
    )
  ) {
    return base.replace(/s$/, '') || base;
  }

  return base.replace(/\s+/g, '_');
}

export function measurementFamily(unitRaw: string): MeasurementFamily {
  const key = canonicalUnitKey(unitRaw);
  if (key === 'fahrenheit' || key === 'celsius') return 'temperature';
  if (VOLUME_KEYS.has(key)) return 'volume';
  if (MASS_KEYS.has(key)) return 'mass';
  if (key === 'pcs') return 'count';

  const u = unitRaw.trim().toLowerCase();
  if (
    u === '-' ||
    u === 'pc' ||
    u === 'pcs' ||
    u === 'piece' ||
    u === 'pieces' ||
    u === 'whole' ||
    u === 'db' ||
    u === 'x' ||
    u === 'ea' ||
    u === 'each' ||
    u === 'clove' ||
    u === 'cloves' ||
    u === 'large' ||
    u === 'medium' ||
    u === 'small' ||
    u === 'pinch' ||
    u === 'dash' ||
    u === 'slice' ||
    u === 'slices' ||
    u === 'bunch' ||
    u === 'bunches' ||
    u === 'head' ||
    u === 'heads' ||
    u === 'stalk' ||
    u === 'stalks' ||
    u === 'sprig' ||
    u === 'sprigs' ||
    u === 'can' ||
    u === 'cans' ||
    u === 'bottle' ||
    u === 'bottles' ||
    u === 'package' ||
    u === 'packages' ||
    u === 'box' ||
    u === 'boxes' ||
    u === 'bag' ||
    u === 'bags'
  ) {
    return 'count';
  }
  if (!u) return 'unknown';
  return 'unknown';
}

/** Display label for a canonical key or raw unit. */
export function displayLabelForUnit(unit: string): string {
  const k = canonicalUnitKey(unit);
  const map: Record<string, string> = {
    fl_oz: 'fl oz',
    tbsp: 'tbsp',
    tsp: 'tsp',
    cup: 'cup',
    pt: 'pt',
    qt: 'qt',
    gal: 'gal',
    ml: 'ml',
    l: 'l',
    cl: 'cl',
    dl: 'dl',
    kg: 'kg',
    g: 'g',
    lb: 'lb',
    oz: 'oz',
    pcs: 'pcs',
    fahrenheit: '°F',
    celsius: '°C',
  };
  return map[k] ?? unit.trim();
}
