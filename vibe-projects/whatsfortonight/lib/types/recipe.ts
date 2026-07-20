export interface Ingredient {
  id: string;
  name: string;
  name_hu?: string | null;
  name_alias?: string | null;
  quantity: number;
  unit: string;
  notes?: string | null;
  group?: string | null;
}

export interface InstructionStep {
  step: number;
  text: string;
  ingredients: string[];
  quantities?: {
    [ingredientId: string]: {
      quantity: number;
      unit: string;
    };
  };
  duration?: number | null;
}

export interface Instructions {
  detailed: InstructionStep[];
  shortened: InstructionStep[];
}

export interface Nutrition {
  perServing: {
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
    sugarG?: number | null;
    fiberG?: number | null;
    sodiumMg?: number | null;
    potassiumMg?: number | null;
    cholesterolMg?: number | null;
  };
  meta?: {
    source?: 'llm' | 'apininjas' | 'external-provider' | 'manual' | 'estimated';
    method?: 'nutrition' | 'nutritionitem' | 'mixed' | 'ingredient-estimate';
    confidence?: 'low' | 'medium' | 'high';
    ingredientCountAnalyzed?: number;
    ingredientCountTotal?: number;
    missingIngredients?: string[];
    enrichedAt?: string;
    cacheHitCount?: number;
    isEstimated?: boolean;
    coverageRatio?: number;
  } | null;
  ingredientBreakdown?: Array<{
    ingredientId: string;
    ingredientName: string;
    query: string;
    quantityText: string;
    source: 'apininjas';
    method: 'nutrition' | 'nutritionitem';
    success: boolean;
    confidence: 'low' | 'medium' | 'high';
    notes?: string | null;
    analysis: {
      servingSizeG?: number | null;
      calories?: number | null;
      protein?: number | null;
      carbs?: number | null;
      fat?: number | null;
      sugarG?: number | null;
      fiberG?: number | null;
      sodiumMg?: number | null;
      potassiumMg?: number | null;
      cholesterolMg?: number | null;
    };
  }>;
}

export interface RecipeData {
  ingredients: Ingredient[];
  instructions: Instructions;
  nutrition: Nutrition;
}

export interface Recipe {
  id: string;
  user_id: string | null;
  title: string;
  description: string | null;
  image_url: string | null;
  source_url: string | null;
  base_servings: number;
  prep_time: number | null;
  cook_time: number | null;
  difficulty: string | null;
  cuisine: string | null;
  category: string | null;
  recipe_data: RecipeData;
  created_at: string;
  updated_at: string;
}

export interface ProcessedRecipeInput {
  title: string;
  description: string;
  baseServings: number;
  prepTime: number;
  cookTime: number;
  difficulty: "easy" | "medium" | "hard";
  cuisine: string;
  category: string;
  ingredients: Ingredient[];
  instructions: Instructions;
  nutrition: Nutrition;
}

