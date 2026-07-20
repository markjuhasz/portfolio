/**
 * HU retail / pantry bridging: Aldi and local packaging often use Hungarian names
 * (e.g. "joghurt") while recipes use English ("yogurt", "Greek yogurt").
 *
 * Design note (yeast example): English recipes say "instant dry yeast" while shelves use
 * "Instant élesztő" / "Élesztő". Without EN↔HU bridging, `ingredientCoveredByNameSet` never
 * connects them, storage-match marks the line missing, and store LIKE search never adds
 * `%élesztő%`. Synonym groups here are the fast path; embeddings / ingredient_id maps are
 * the fallback for harder cases.
 */

/** True if the string refers to yogurt in EN or common HU product wording. */
export function mentionsYogurt(s: string): boolean {
  const x = s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
  return (
    /\byogh?urt\b/.test(x) ||
    /\bjoghurt\b/.test(x) ||
    /\bjogurt\b/.test(x) ||
    /\bgreek\b.*\byogh?urt\b/.test(x) ||
    /\bgörög\b.*\bjoghurt\b/.test(x) ||
    /\bplain\b.*\byogh?urt\b/.test(x) ||
    /\bnatur\b.*\bjoghurt\b/.test(x) ||
    /\bnatúr\b.*\bjoghurt\b/.test(x)
  );
}

/**
 * Baker's / leavening yeast (English recipe text + Hungarian packaging: "élesztő").
 * Excludes nutritional yeast and yeast extract — different shopping intent.
 */
export function mentionsBakersYeast(s: string): boolean {
  const raw = s.trim();
  const lower = raw.toLowerCase();
  const x = lower.normalize('NFD').replace(/\p{M}/gu, '');
  if (/\bnutritional\b/.test(x) || /\byeast extract\b/.test(x)) return false;
  if (/\byeast\b/.test(x)) return true;
  if (/\beleszto\b/.test(x)) return true;
  if (lower.includes('élesztő')) return true;
  return false;
}

/** Chicken eggs in EN/HU retail naming. */
export function mentionsEggs(s: string): boolean {
  const raw = s.trim().toLowerCase();
  const x = raw.normalize('NFD').replace(/\p{M}/gu, '');
  return (
    /\begg(s)?\b/.test(x) ||
    /\begg\s+white(s)?\b/.test(x) ||
    /\begg\s+yolk(s)?\b/.test(x) ||
    /\btojas\b/.test(x) ||
    raw.includes('tojás')
  );
}

/**
 * LIKE patterns for retailer_catalog_products / store_products name search.
 * Includes original English tokens plus HU equivalents (e.g. joghurt for yogurt).
 */
export function huRetailNameLikePatterns(
  ingredientName: string,
  aliases?: readonly string[]
): string[] {
  const raw = ingredientName.trim();
  const lower = raw.toLowerCase();
  const patterns = new Set<string>();

  const add = (substr: string) => {
    const t = substr.trim().toLowerCase();
    if (t.length >= 3) {
      patterns.add(`%${t.slice(0, 48)}%`);
    }
  };

  for (const w of lower.split(/\s+/)) {
    add(w);
  }
  if (patterns.size === 0 && raw.length >= 2) {
    add(lower);
  }

  if (aliases && aliases.length) {
    for (const a of aliases) add(a);
  }

  if (mentionsYogurt(raw)) {
    add('joghurt');
    add('jogurt');
    if (/\bgreek\b/i.test(raw) || /\bgörög\b/i.test(lower)) {
      add('görög');
      add('görög joghurt');
    }
  }

  if (/\bcheese\b/i.test(raw) || /\bsajt\b/i.test(lower)) {
    add('sajt');
  }
  if (/\bmilk\b/i.test(raw) && !/\bcoconut\b/i.test(raw) && !/\bplant\b/i.test(raw)) {
    add('tej');
  }
  if (/\bbutter\b/i.test(raw)) {
    add('vaj');
  }
  if (/\bpotato\b/i.test(raw) || /\bsweet potato\b/i.test(raw)) {
    add('burgonya');
    add('édesburgonya');
  }

  if (
    /\b(white sugar|granulated sugar|caster sugar|sugar)\b/i.test(raw) ||
    /krist[aá]lycukor|porcukor|barna cukor|cukor/i.test(lower)
  ) {
    add('cukor');
    add('kristálycukor');
    add('kristalycukor');
  }

  if (
    /\blemon juice\b/i.test(raw) ||
    /citroml[eé]|citrom leve|lemon juice/i.test(lower)
  ) {
    add('citromlé');
    add('citromle');
    add('citrom');
    add('lemon');
  } else if (/\blemon\b/i.test(raw) || /citrom/.test(lower)) {
    add('citrom');
    add('lemon');
  }

  if (/\bbell\s+peppers?\b/i.test(raw) || lower.includes('kaliforniai paprika')) {
    add('paprika');
    add('kaliforniai paprika');
    add('paprika kaliforniai');
  }

  if (/\bchicken\s+breasts?\b/i.test(raw) || lower.includes('csirkemell')) {
    add('csirkemell');
    add('csirke mell');
  }

  if (/\bchicken\s+thighs?\b/i.test(raw) || lower.includes('csirkecomb')) {
    add('csirkecomb');
    add('csirke comb');
  }

  if (/\bbasil\b/i.test(raw) || /bazsalikom|bazsalik|fuszerbazsalikom/i.test(lower)) {
    add('bazsalikom');
    add('fűszerbazsalikom');
  }

  if (
    /\b(blueberr(ies|y)|bilberry|huckleberry)\b/i.test(raw) ||
    lower.includes('áfonya') ||
    lower.includes('afonya')
  ) {
    add('áfonya');
    add('afonya');
  }

  if (/\b(cabbage|kraut)\b/i.test(raw) || /\bk[aá]poszt/i.test(lower)) {
    add('káposzta');
    add('kaposzta');
    add('fejes káposzta');
    add('vörös káposzta');
    add('voros kaposzta');
  }

  /** Carrot (EN recipes) ↔ HU shelf wording (often "sárgarépa", "répa"). */
  if (
    /\bcarrots?\b/i.test(raw) ||
    /\brépa\b/i.test(lower) ||
    lower.includes('sárgarépa') ||
    lower.includes('sargarepa')
  ) {
    add('répa');
    add('sárgarépa');
    add('sargarepa');
    add('carrot');
  }

  if (mentionsBakersYeast(raw)) {
    add('élesztő');
    add('eleszt');
    add('szárított élesztő');
  }

  if (mentionsEggs(raw)) {
    add('egg');
    add('eggs');
    add('tojás');
    add('tojas');
  }

  return [...patterns];
}

/**
 * Pantry line vs recipe ingredient: treat EN yogurt and HU joghurt as the same staple.
 */
export function huPantryCoversRecipeIngredient(
  recipeIngredientLower: string,
  pantryLineLower: string
): boolean {
  if (mentionsEggs(recipeIngredientLower) && mentionsEggs(pantryLineLower)) {
    return true;
  }
  if (mentionsYogurt(recipeIngredientLower) && mentionsYogurt(pantryLineLower)) {
    return true;
  }
  if (
    mentionsBakersYeast(recipeIngredientLower) &&
    mentionsBakersYeast(pantryLineLower)
  ) {
    return true;
  }
  return false;
}
