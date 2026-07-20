// Database types for new tables

export interface UserProfile {
  id: string;
  email: string | null;
  preferences_json: {
    liked_ingredients?: string[];
    liked_cuisines?: string[];
    ingredient_counts?: Record<string, number>;
    /** ISO timestamp when kitchen starter pack was applied */
    pantry_starter_applied_at?: string;
    /** ISO timestamp when user hid the starter card without applying */
    pantry_starter_dismissed_at?: string;
    /** Optional server-side mirror of recipe unit display prefs (client uses localStorage). */
    measurement_preferences?: {
      preset?: 'metric' | 'us_cooking' | 'custom';
      unitOverrides?: Record<string, string>;
      ingredientUnitOverrides?: Record<string, string>;
    };
  };
  created_at: string;
  updated_at: string;
}

export interface RecipeLike {
  id: string;
  user_id: string;
  recipe_id: string;
  created_at: string;
}

export interface RecipeRating {
  id: string;
  user_id: string;
  recipe_id: string;
  rating: number; // 1-5
  created_at: string;
  updated_at: string;
}

export interface ShelfItem {
  id: string;
  user_id: string;
  item_name: string;
  quantity: number;
  unit: string;
  category: 'fridge' | 'essential' | 'spice' | 'other';
  added_at: string;
  expires_at: string | null;
}

// Keep for backward compatibility during migration
export interface FridgeItem {
  id: string;
  user_id: string;
  item_name: string;
  quantity: number;
  unit: string;
  added_at: string;
  expires_at: string | null;
}

export interface Essential {
  id: string;
  user_id: string;
  item_name: string;
  quantity: number;
  unit: string;
  added_at: string;
}

export interface ShoppingListItem {
  id: string;
  user_id: string;
  list_id: string;
  item_name: string;
  quantity: number;
  unit: string;
  added_at: string;
  checked: boolean;
  /** Joined from `shopping_lists` (GET /api/shopping-list) */
  list_name?: string;
  list_kind?: 'manual' | 'meal_plan';
  list_meal_plan_id?: string | null;
  /** Optional product refs (migration 028) — set when a specific SKU was picked. */
  store_product_store_id?: string | null;
  store_product_ean?: string | null;
  retailer_catalog_product_id?: string | null;
  price_huf_snapshot?: number | null;
  nutriscore_grade_snapshot?: string | null;
  packs_needed?: number | null;
  suggested_product_name?: string | null;
  matched_product_name?: string | null;
}

export interface MealPlan {
  id: string;
  user_id: string;
  week_start_date: string; // YYYY-MM-DD
  meals_json: {
    monday?: string | null; // recipe_id
    tuesday?: string | null;
    wednesday?: string | null;
    thursday?: string | null;
    friday?: string | null;
    saturday?: string | null;
    sunday?: string | null;
  };
  created_at: string;
  updated_at: string;
}

export interface SwipingSession {
  id: string;
  created_by: string;
  session_code: string;
  status: 'active' | 'completed' | 'expired';
  created_at: string;
  expires_at: string;
}

export interface SessionParticipant {
  id: string;
  session_id: string;
  user_id: string;
  joined_at: string;
}

export interface SessionSwipe {
  id: string;
  session_id: string;
  user_id: string;
  recipe_id: string;
  action: 'like' | 'dislike';
  created_at: string;
}

export interface SessionMatch {
  id: string;
  session_id: string;
  recipe_id: string;
  matched_at: string;
}

export type PantryLocation =
  | 'fridge'
  | 'freezer'
  | 'pantry'
  | 'herbs_spices'
  | 'other';

export interface PantryItem {
  id: string;
  user_id: string;
  ingredient_id: string | null;
  custom_label: string | null;
  /** Aldi storefront catalog row — nutrition + EN name via OFF match */
  retailer_catalog_product_id: string | null;
  store_product_ean: string | null;
  store_product_store_id: string | null;
  location: PantryLocation;
  quantity: number;
  unit: string;
  best_before: string | null;
  health_score: string | null;
  notes: string | null;
  legacy_shelf_item_id: string | null;
  created_at: string;
  updated_at: string;
  ingredient_name?: string | null;
  ingredient_category?: string | null;
  ingredient_nutriscore_grade?: string | null;
  ingredient_additives_risk?: string | null;
  store_product_name?: string | null;
}

export interface PantryStarterItem {
  id: string;
  ingredient_id: string;
  default_quantity: number;
  default_unit: string;
  default_location: PantryLocation;
  sort_order: number;
}

