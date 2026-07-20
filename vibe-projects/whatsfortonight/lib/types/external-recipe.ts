export type RecipeProvider =
  | 'spoonacular'
  | 'edamam'
  | 'themealdb'
  | 'recipepuppy'
  | 'dummyjson'
  | 'apininjas';

export interface ExternalRecipe {
  id: string;
  title: string;
  description?: string;
  image?: string;
  sourceUrl?: string;
  prepTime?: number;
  cookTime?: number;
  servings?: number;
  cuisine?: string;
  category?: string;
  ingredients?: Array<{ name: string; amount?: number; unit?: string }>;
  instructions?: string[];
  nutrition?: {
    calories?: number;
    protein?: number;
    carbs?: number;
    fat?: number;
  };
  provider: RecipeProvider;
}

export interface SearchOptions {
  query?: string;
  cuisine?: string;
  diet?: string;
  maxPrepTime?: number;
  maxResults?: number;
  /** Edamam `from` / Spoonacular `offset` for paginated search */
  offset?: number;
  ingredients?: string[];
}
