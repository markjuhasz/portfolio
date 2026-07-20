export type DiscoverDietKey =
  | 'vegetarian'
  | 'vegan'
  | 'dairy_free'
  | 'gluten_free'
  | 'nut_free'
  | 'egg_free'
  | 'soy_free'
  | 'pescatarian';

export type DiscoverHealthLabel =
  | 'good_fit'
  | 'lighter'
  | 'balanced'
  | 'higher_protein'
  | 'neutral';

export type DiscoverSortKey =
  | 'best-match'
  | 'pantry-match'
  | 'healthiest'
  | 'fastest'
  | 'available-in-store';

export type DiscoverRecipeAugmentation = {
  pantry_matched_count?: number;
  missing_ingredient_count?: number;
  missing_ingredient_sample?: string[];
  store_missing_available_count?: number;
  all_missing_available_at_store?: boolean;
  calories_per_serving?: number | null;
  calories_estimated?: boolean;
  protein_g_per_serving?: number | null;
  carbs_g_per_serving?: number | null;
  fat_g_per_serving?: number | null;
  health_score?: number;
  health_label?: DiscoverHealthLabel;
  dietary_flags?: Partial<Record<DiscoverDietKey, boolean>>;
  availability_notes?: string[];
  substitution_hints?: string[];
  seasonal_now?: boolean;
  lower_sugar?: boolean;
  discover_rank_score?: number;
};

export type DiscoverFilterOptions = {
  cuisine?: string;
  cuisines?: string[];
  includeIngredients?: string[];
  excludeIngredients?: string[];
  maxPrepTime?: number;
  difficulty?: string;
  mealType?: string;
  maxCalories?: number;
  minProtein?: number;
  minPantryCoverage?: number;
  storeMatchMin?: number;
  storeMatchOnly?: boolean;
  highProtein?: boolean;
  lowerSugar?: boolean;
  healthierFirst?: boolean;
  dietary?: Partial<Record<DiscoverDietKey, boolean>>;
};
