import type { Recipe } from '../types/recipe';

/** Synthetic recipe for portfolio iframe preview — no database. */
export const portfolioDemoRecipe: Recipe = {
  id: 'demo-garlic-pasta',
  user_id: null,
  title: 'Garlic Butter Pasta',
  description: 'Quick weeknight pasta with parsley and parmesan.',
  image_url: null,
  source_url: null,
  base_servings: 2,
  prep_time: 10,
  cook_time: 15,
  difficulty: 'easy',
  cuisine: 'Italian',
  category: 'Main',
  recipe_data: {
    ingredients: [
      { id: 'i1', name: 'spaghetti', quantity: 200, unit: 'g' },
      { id: 'i2', name: 'butter', quantity: 40, unit: 'g' },
      { id: 'i3', name: 'garlic', quantity: 4, unit: 'cloves' },
      { id: 'i4', name: 'parsley', quantity: 2, unit: 'tbsp' },
      { id: 'i5', name: 'parmesan', quantity: 30, unit: 'g' },
    ],
    instructions: {
      detailed: [
        {
          step: 1,
          text: 'Boil salted water and cook spaghetti until al dente, about 9 minutes.',
          ingredients: ['i1'],
          duration: 540,
        },
        {
          step: 2,
          text: 'Melt butter in a wide pan. Add minced garlic; stir 30 seconds until fragrant.',
          ingredients: ['i2', 'i3'],
          duration: 30,
        },
        {
          step: 3,
          text: 'Drain pasta, reserving ½ cup water. Toss pasta in the pan with a splash of reserved water.',
          ingredients: ['i1'],
        },
        {
          step: 4,
          text: 'Finish with parsley, black pepper, and parmesan. Serve immediately.',
          ingredients: ['i4', 'i5'],
        },
      ],
      shortened: [],
    },
    nutrition: {
      perServing: {
        calories: 420,
        protein: 14,
        carbs: 52,
        fat: 18,
      },
      meta: { source: 'manual', confidence: 'medium' },
    },
  },
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};
