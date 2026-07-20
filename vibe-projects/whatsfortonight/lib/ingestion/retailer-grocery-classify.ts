/**
 * Rule-based grocery vs non-food for retailer catalog rows (HU/EN packaging).
 * Used before ingredient embedding: non_food SKUs are excluded from taxonomy mapping.
 */

export type GroceryKind = 'food_drink' | 'non_food' | 'unknown';

export type RetailerGroceryInput = {
  name: string;
  category: string | null;
  /** JSON array of breadcrumb labels or null */
  breadcrumbs_json: unknown;
};

function blob(p: RetailerGroceryInput): string {
  const name = (p.name ?? '').toLowerCase();
  const cat = (p.category ?? '').toLowerCase();
  let bc = '';
  if (Array.isArray(p.breadcrumbs_json)) {
    bc = p.breadcrumbs_json.map((x) => String(x)).join(' ').toLowerCase();
  }
  return `${name} ${cat} ${bc}`.trim();
}

/** Strong signals: cleaning, hygiene non-edible, household durables, toys, garden non-edible, pet non-food. */
const NON_FOOD_RE = new RegExp(
  [
    // Cleaning / chemicals
    'mosószer',
    'mosogatóg[eé]p',
    'mosogatószer',
    'tisztítószer',
    'tisztító\\s*szer',
    'fertőtlenítő',
    'szaniter',
    'wc[-\\s]?tisztító',
    'vízkő',
    'ablaktisztító',
    'padlótisztító',
    'zsíroldó',
    'szárító\\s*golyó',
    'öblítő\\b',
    // Paper / household disposables (non-edible)
    'wc[-\\s]?papír',
    'toalettpapír',
    'papírtörlő',
    'zsebkendő',
    'szalvéta',
    'papírszalvéta',
    // Personal care (typically not “grocery food” for recipe matching)
    'fogkrém',
    'fogkefe',
    'szájvíz',
    'dezodor',
    'sampon',
    'tusfürdő',
    'borotva',
    'borotv',
    'betét',
    'tampon',
    'intim',
    // Baby non-food (exclude baby food with word bébiétel etc. separately)
    'pelenka',
    'baba\\s*apró',
    // Electronics / hardware
    '\\belem\\b',
    'akkumulátor',
    'lámpa\\b',
    'izzó',
    'led\\b',
    'hosszabbító',
    'kábel',
    // Kitchen non-food consumables
    'sütőpapír',
    'alufólia',
    'folpack',
    'fólia\\s*csom',
    'szívacs',
    'mosogató\\s*szivacs',
    'dörzsi',
    // Bags / trash
    'szemetes',
    'zsák\\s*\\d',
    // Toys / non-grocery
    'játék\\b',
    'puzzle',
    'kártyajáték',
    // Garden non-food
    'cserép',
    'virágföld',
    'vetőmag\\b',
    'növénytáp\\b',
    // Textile / apparel in store
    'zokni\\b',
    'textil\\b',
    'törölköző',
    // Pet accessories (not pet food)
    'póráz',
    'nyakörv',
    'macskaalom',
    // Air fresheners
    'illatosító',
    'légfrissítő',
    // English (import packaging)
    '\\bdetergent\\b',
    '\\bdisinfect',
    '\\btoilet\\s*paper\\b',
    '\\bpaper\\s*towels?\\b',
    '\\bshampoo\\b',
    '\\bshower\\s*gel\\b',
    '\\btoothpaste\\b',
    '\\bbatter(?:y|ies)\\b',
    '\\bled\\b',
    '\\blight\\s*bulb',
  ].join('|'),
  'iu'
);

/** Category / aisle text that is almost never “recipe ingredient” food. */
const NON_FOOD_CATEGORY_RE = new RegExp(
  [
    'háztartás',
    'tisztít',
    'vegyi',
    'higién',
    'papír-',
    'papír és',
    'textil',
    'játék',
    'kert(?!.*gyüm)', // kertész without fruit context
    'autó[- ]',
    'irodaszer',
    'lámpa',
    'elektron',
    'bútor',
    'háziállat\\s*felszer',
    'állateledel\\s*(-|\\s)tál', // bowls - edge skip
  ].join('|'),
  'iu'
);

/** Name or blob looks like normal edible retail food / drink. */
const FOOD_DRINK_RE = new RegExp(
  [
    'tej\\b',
    'joghurt',
    'jogurt',
    'sajt',
    'vaj\\b',
    'tejföl',
    'kenyér',
    'pékség',
    'hús',
    'csirke',
    'pulyka',
    'marha',
    'kolbász',
    'sonka',
    'hal\\b',
    'szárnyas',
    'tojás',
    'zöldség',
    'gyümölcs',
    'tészta',
    'rizs',
    'konzerv',
    'üdít',
    'ital',
    'víz\\b',
    'lé\\b',
    'sör\\b',
    'bor\\b',
    'kávé',
    'tea\\b',
    'csoki',
    'keksz',
    'jégkrém',
    'fagylalt',
    'tejtermék',
    'snack',
    'chips',
    'olaj\\b',
    'ecet',
    'cukor',
    'liszt',
    'fagyasztott',
    'mirelit',
    'ready\\s*meal',
    '\\byogurt\\b',
    '\\bcheese\\b',
    '\\bmilk\\b',
    '\\bbread\\b',
    '\\bchicken\\b',
    '\\bwater\\b',
    '\\bjuice\\b',
  ].join('|'),
  'iu'
);

export function classifyRetailerGroceryKind(
  p: RetailerGroceryInput
): { kind: GroceryKind; reason: string } {
  const n = (p.name ?? '').trim();
  const b = blob(p);

  if (!n) {
    return { kind: 'unknown', reason: 'empty_name' };
  }

  const nameLower = n.toLowerCase();

  // Product title: non-food keywords first (avoid “tej” matching a detergent line).
  if (NON_FOOD_RE.test(nameLower)) {
    return { kind: 'non_food', reason: 'name_non_food_keywords' };
  }

  if (FOOD_DRINK_RE.test(nameLower)) {
    return { kind: 'food_drink', reason: 'name_food_keywords' };
  }

  // Category / breadcrumb aisle (weaker — only if no food in name)
  if (NON_FOOD_CATEGORY_RE.test(b) && !FOOD_DRINK_RE.test(nameLower)) {
    return { kind: 'non_food', reason: 'category_non_food_aisle' };
  }

  if (FOOD_DRINK_RE.test(b)) {
    return { kind: 'food_drink', reason: 'blob_food_keywords' };
  }

  if (NON_FOOD_RE.test(b)) {
    return { kind: 'non_food', reason: 'blob_non_food_keywords' };
  }

  return { kind: 'unknown', reason: 'no_rule_match' };
}
