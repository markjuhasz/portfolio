/**
 * Post-filters for embedding/hybrid top-K hits when cosine confuses unrelated pairs
 * (e.g. tofu SKU near dairy cheese, iceberg lettuce near Schmaltz).
 */

export type IngredientRow = { id: string; name: string; category: string };

export type ScoredIndex = { index: number; sim: number };

/**
 * Drop candidates that contradict obvious product-name signals.
 */
export function filterHybridIngredientCandidates(opts: {
  productName: string;
  candidates: ScoredIndex[];
  ingredients: IngredientRow[];
}): ScoredIndex[] {
  const n = opts.productName.toLowerCase();
  const out: ScoredIndex[] = [];

  for (const c of opts.candidates) {
    const ing = opts.ingredients[c.index];
    if (!ing) continue;
    const iname = ing.name.toLowerCase();
    const icat = (ing.category ?? '').toLowerCase();

    if (/\btofu\b/i.test(n)) {
      const looksDairyCheese =
        (icat === 'dairy' || /\b(cheese|sajt|mozzarella|cheddar|mascarpone|ricotta|cream cheese)\b/i.test(iname)) &&
        !/\b(tofu|tempeh|seitan|soy|vegan cheese|plant)\b/i.test(iname);
      if (looksDairyCheese) continue;
    }

    if (/jégsaláta|jég\s*saláta/i.test(n)) {
      if (/\bschmaltz\b|\blard\b|duck fat|zsír|smalec/i.test(iname)) continue;
    }

    // Potato vs sweet potato: reject édesburgonya/sweet-potato products when the recipe
    // asks for plain potato (and vice versa) — cosine frequently conflates them in HU.
    {
      const productIsSweet = /édesburgonya|edesburgonya|batáta|sweet\s*potato/i.test(n);
      const productIsPlainPotato =
        /\bburgonya\b|\bkrumpli\b|\bpotato(es)?\b/i.test(n) && !productIsSweet;
      const ingredientIsSweet = /sweet\s*potato|édesburgonya|batáta/i.test(iname);
      const ingredientIsPlainPotato =
        /\bpotato\b/i.test(iname) && !ingredientIsSweet;
      if (ingredientIsPlainPotato && productIsSweet) continue;
      if (ingredientIsSweet && productIsPlainPotato) continue;
    }

    // Leek (póréhagyma) vs onion (hagyma/vöröshagyma/lila hagyma): don't recommend a plain
    // onion SKU for a leek line, and vice versa — both match "*hagyma*" substrings.
    {
      const productIsLeek = /póré|pore\s*hagyma|\bleek\b/i.test(n);
      const productIsOnionNotLeek =
        /\bhagyma\b|\bvörös|\blila\b|\byellow onion|\bred onion|\bonion\b/i.test(n) &&
        !productIsLeek;
      const ingredientIsLeek = /\bleek\b|póréhagyma/i.test(iname);
      const ingredientIsOnionNotLeek =
        /\bonion\b|\bhagyma\b/i.test(iname) && !ingredientIsLeek;
      if (ingredientIsLeek && productIsOnionNotLeek) continue;
      if (ingredientIsOnionNotLeek && productIsLeek) continue;
    }

    // Meat / poultry / fish lines vs fresh fruit SKUs (embeddings often confuse "breast" with produce).
    {
      const productStrictFruit =
        /\b(alma|apple|idared|jonagold|granny|gala|pink lady|körte|korte|pear|banán|banana|narancs|orange|citrom|lemon|lime|szőlő|szolo|eper|strawberr|málna|malna|raspberry|áfonya|afonya|blueberr|datolya)\b/i.test(
          n
        );
      const productHasMeatSignal =
        /\b(csirke|chicken|pulyka|turkey|kacsa|duck|liba|goose|marha|beef|sertés|sertes|pork|bárány|barany|borjú|borju|lamb|veal|hal|fish|lazac|salmon|tonhal|tuna|kolbász|kolbasz|sonka|hurka|csirkemell|csirke\s*comb|mellfil|mell\s*fil|mellfilé|mellfile|filé|file|darált|daralt)\b/i.test(
          n
        );
      const ingredientIsMeatFishPoultry =
        /\b(chicken\s*breast|chicken\s*thigh|csirkemell|csirkecomb)\b/i.test(iname) ||
        (icat === 'protein' &&
          /\b(chicken|turkey|duck|goose|quail|beef|pork|lamb|veal|marha|sertés|sertes|csirke|pulyka|bárány|barany|borjú|borju|hal|fish|salmon|tuna|thon|breast|thigh|wing|drumstick)\b/i.test(
            iname
          ));
      if (ingredientIsMeatFishPoultry && productStrictFruit && !productHasMeatSignal) continue;
    }

    out.push(c);
  }

  return out;
}

/** Single product ↔ ingredient check (same rules as {@link filterHybridIngredientCandidates}). */
export function hybridPairPassesProductGuards(
  productNameHu: string,
  ingredient: IngredientRow
): boolean {
  return (
    filterHybridIngredientCandidates({
      productName: productNameHu,
      candidates: [{ index: 0, sim: 1 }],
      ingredients: [ingredient],
    }).length > 0
  );
}
