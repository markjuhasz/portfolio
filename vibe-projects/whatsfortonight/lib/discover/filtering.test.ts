import { describe, expect, it } from 'vitest';
import {
  recipeMatchesDiscoverFilters,
  scoreDiscoverRecipe,
  sortDiscoverRecipes,
} from '@/lib/discover/filtering';

describe('discover filtering', () => {
  const pantryFirst = {
    title: 'Fast chicken bowl',
    pantry_coverage: 0.8,
    availability_at_store: 0.95,
    all_missing_available_at_store: true,
    calories_per_serving: 540,
    protein_g_per_serving: 31,
    health_score: 82,
    lower_sugar: true,
    dietary_flags: {
      gluten_free: true,
      dairy_free: true,
    },
    prep_time: 15,
    cook_time: 10,
  };

  const lighterButLowerProtein = {
    title: 'Tomato pasta',
    pantry_coverage: 0.35,
    availability_at_store: 0.7,
    all_missing_available_at_store: false,
    calories_per_serving: 460,
    protein_g_per_serving: 12,
    health_score: 68,
    lower_sugar: true,
    dietary_flags: {
      gluten_free: false,
      dairy_free: true,
    },
    prep_time: 20,
    cook_time: 15,
  };

  it('matches advanced filters against discovery signals', () => {
    expect(
      recipeMatchesDiscoverFilters(pantryFirst, {
        maxCalories: 560,
        minProtein: 25,
        minPantryCoverage: 0.6,
        storeMatchOnly: true,
        lowerSugar: true,
        dietary: { gluten_free: true, dairy_free: true },
      })
    ).toBe(true);

    expect(
      recipeMatchesDiscoverFilters(lighterButLowerProtein, {
        minProtein: 25,
        dietary: { gluten_free: true },
      })
    ).toBe(false);
  });

  it('keeps best-match ordering stable and pantry-first', () => {
    const ranked = sortDiscoverRecipes([lighterButLowerProtein, pantryFirst]);
    expect(ranked[0].title).toBe('Fast chicken bowl');
    expect(scoreDiscoverRecipe(pantryFirst)).toBeGreaterThan(
      scoreDiscoverRecipe(lighterButLowerProtein)
    );
  });
});
