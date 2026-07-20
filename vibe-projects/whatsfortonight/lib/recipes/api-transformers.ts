/**
 * Transformers for converting external API responses to internal recipe format
 */

import type { ExternalRecipe } from '@/lib/types/external-recipe';
import { ProcessedRecipeInput, Ingredient, InstructionStep } from '@/lib/types/recipe';

/**
 * Convert imperial units to metric
 */
function convertToMetric(amount: number, unit: string): { quantity: number; unit: string } {
  const unitLower = unit.toLowerCase().trim();

  // Volume conversions
  if (unitLower.includes('cup')) {
    return { quantity: amount * 240, unit: 'ml' };
  }
  if (unitLower.includes('tablespoon') || unitLower === 'tbsp') {
    return { quantity: amount * 15, unit: 'ml' };
  }
  if (unitLower.includes('teaspoon') || unitLower === 'tsp') {
    return { quantity: amount * 5, unit: 'ml' };
  }
  if (unitLower.includes('pint')) {
    return { quantity: amount * 473, unit: 'ml' };
  }
  if (unitLower.includes('quart')) {
    return { quantity: amount * 946, unit: 'ml' };
  }
  if (unitLower.includes('gallon')) {
    return { quantity: amount * 3785, unit: 'ml' };
  }
  if (unitLower.includes('fl oz') || unitLower === 'fluid ounce') {
    return { quantity: amount * 30, unit: 'ml' };
  }

  // Weight conversions
  if (unitLower.includes('pound') || unitLower === 'lb') {
    return { quantity: amount * 454, unit: 'g' };
  }
  if (unitLower.includes('ounce') || unitLower === 'oz') {
    if (!unitLower.includes('fluid')) {
      return { quantity: amount * 28, unit: 'g' };
    }
  }

  // If already metric or unknown, return as-is
  if (['g', 'kg', 'ml', 'l', 'mg'].some((m) => unitLower.includes(m))) {
    return { quantity: amount, unit: unit };
  }

  // Unknown amount-only lines (common when parsing failed) — avoid fake grams
  if (!unit || unit.trim() === '') {
    return { quantity: amount, unit: 'item' };
  }

  return { quantity: amount, unit: unit };
}

/**
 * Parse ingredient string to extract quantity and unit
 */
function parseIngredient(
  name: string,
  amount?: number,
  unit?: string
): { name: string; quantity: number; unit: string } {
  let ingredientName = name.trim();
  let quantity = amount || 1;
  let unitStr = unit || '';

  // If amount/unit are provided separately, remove them from the name to avoid duplication
  if (amount !== undefined || unit) {
    // Remove leading numbers and units from the name
    // Pattern: optional number, optional unit (g, ml, tsp, etc.), then the actual name
    ingredientName = ingredientName.replace(/^\d+(?:\.\d+)?\s*(?:g|kg|ml|l|mg|tsp|tbsp|cup|cups|oz|lb|pound|pounds)?\s*/i, '');
    // Also remove if the unit is at the start: "60g Lard" -> "Lard"
    if (unit) {
      const unitPattern = new RegExp(`^\\d+(?:\\.\\d+)?\\s*${unit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*`, 'i');
      ingredientName = ingredientName.replace(unitPattern, '');
    }
    ingredientName = ingredientName.trim();
  } else {
    // If no amount/unit provided, try to parse from name
    const match = ingredientName.match(/^(\d+(?:\.\d+)?)\s*([a-zA-Z]+)?\s+(.+)$/);
    if (match) {
      quantity = parseFloat(match[1]);
      unitStr = match[2] || '';
      ingredientName = match[3];
    }
  }

  // Convert to metric
  const converted = convertToMetric(quantity, unitStr);

  return {
    name: ingredientName,
    quantity: converted.quantity,
    unit: converted.unit,
  };
}

/**
 * Transform external recipe to internal format
 */
export function transformExternalRecipe(
  externalRecipe: ExternalRecipe,
  ingredientIndex: number = 1
): ProcessedRecipeInput {
  // Transform ingredients - handle missing or invalid data
  const ingredients: Ingredient[] = (externalRecipe.ingredients || [])
    .filter((ing) => ing && ing.name && ing.name.trim()) // Filter out invalid ingredients
    .map((ing, index) => {
      try {
        const parsed = parseIngredient(ing.name, ing.amount, ing.unit);
        return {
          id: `ing-${ingredientIndex + index}`,
          name: parsed.name,
          quantity: parsed.quantity,
          unit: parsed.unit,
          notes: null,
          group: null,
        };
      } catch (error) {
        console.error('Error parsing ingredient:', ing, error);
        // Return a default ingredient if parsing fails
        return {
          id: `ing-${ingredientIndex + index}`,
          name: ing.name || 'Unknown ingredient',
          quantity: ing.amount || 1,
          unit: ing.unit || 'g',
          notes: null,
          group: null,
        };
      }
    });

  // Transform instructions - handle missing or invalid data
  // Filter out invalid instructions (just numbers, headings, too short, etc.)
  const validInstructions = (externalRecipe.instructions || [])
    .filter((instruction) => {
      if (!instruction || typeof instruction !== 'string') return false;
      const text = instruction.trim();
      
      // Filter out empty strings
      if (!text) return false;
      
      // Filter out instructions that are just numbers (like "2", "3", etc.)
      if (/^\d+$/.test(text)) return false;
      
      // Filter out very short text (less than 10 characters) unless it's meaningful
      if (text.length < 10) {
        // Allow short but meaningful instructions
        const meaningfulShort = /^(add|mix|stir|heat|cook|bake|fry|boil|simmer|chop|dice|slice|peel|grate|season|salt|pepper)/i.test(text);
        if (!meaningfulShort) return false;
      }
      
      // Filter out headings (all caps, very short)
      if (text.length < 20 && text === text.toUpperCase() && /^[A-Z\s]+$/.test(text)) {
        return false;
      }
      
      // Filter out instructions that are just punctuation or special characters
      if (/^[^\w\s]+$/.test(text)) return false;
      
      return true;
    })
    .map((instruction) => String(instruction).trim());

  /**
   * Enhance instruction text to include units for mentioned ingredients
   */
  function enhanceInstructionWithUnits(
    instructionText: string,
    ingredients: Ingredient[]
  ): string {
    let enhancedText = instructionText;
    
    // Sort ingredients by name length (longest first) to avoid partial matches
    const sortedIngredients = [...ingredients].sort(
      (a, b) => b.name.length - a.name.length
    );

    for (const ing of sortedIngredients) {
      const ingredientName = ing.name;
      const ingredientNameLower = ingredientName.toLowerCase();
      const textLower = enhancedText.toLowerCase();

      // Check if ingredient is mentioned in the instruction
      if (!textLower.includes(ingredientNameLower)) {
        continue;
      }

      // Check if the instruction already contains a quantity/unit pattern near the ingredient name
      // Pattern: number + optional space + unit (g, kg, ml, l, etc.) + optional space + ingredient name
      // or: ingredient name + optional space + number + optional space + unit
      const quantityUnitPattern = /\d+(?:\.\d+)?\s*(?:g|kg|ml|l|mg|tsp|tbsp|cup|cups|oz|lb|pound|pounds|piece|pieces|item|items|clove|cloves|bunch|bunches|head|heads|slice|slices|dash|pinch|handful|handfuls)/i;
      
      // Find the position of the ingredient name in the text
      const nameIndex = textLower.indexOf(ingredientNameLower);
      const beforeName = enhancedText.substring(0, nameIndex);
      const afterName = enhancedText.substring(nameIndex + ingredientName.length);
      
      // Check if there's already a quantity/unit before or after the ingredient name
      const hasQuantityBefore = quantityUnitPattern.test(beforeName.slice(-30)); // Check last 30 chars before name
      const hasQuantityAfter = quantityUnitPattern.test(afterName.slice(0, 30)); // Check first 30 chars after name
      
      if (hasQuantityBefore || hasQuantityAfter) {
        // Already has a quantity/unit, skip
        continue;
      }

      // Format quantity: remove trailing zeros for whole numbers
      const formattedQuantity =
        ing.quantity % 1 === 0
          ? ing.quantity.toString()
          : ing.quantity.toFixed(2).replace(/\.?0+$/, '');

      // Determine if we need a space between quantity and unit
      // Short units (g, ml, kg, l, etc.) typically don't need a space: "400g"
      // Longer units (cup, tablespoon, etc.) need a space: "2 cups"
      const shortUnits = new Set(['g', 'kg', 'mg', 'ml', 'l', 'oz', 'lb']);
      const needsSpace = !shortUnits.has(ing.unit.toLowerCase());
      const quantityWithUnit = needsSpace
        ? `${formattedQuantity} ${ing.unit}`
        : `${formattedQuantity}${ing.unit}`;

      // Add quantity and unit before the ingredient name
      // Try to insert it naturally: "Add 400g pasta" instead of "Add pasta (400g)"
      const nameRegex = new RegExp(
        `\\b${ingredientName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`,
        'i'
      );
      
      enhancedText = enhancedText.replace(
        nameRegex,
        `${quantityWithUnit} ${ingredientName}`
      );
    }

    return enhancedText;
  }

  const instructionSteps: InstructionStep[] = validInstructions
    .map((instruction, index) => {
      const stepNumber = index + 1;
      let stepText = instruction;

      // Extract ingredient IDs mentioned in this step
      const mentionedIngredients: string[] = [];
      const quantities: Record<string, { quantity: number; unit: string }> = {};

      ingredients.forEach((ing) => {
        if (stepText.toLowerCase().includes(ing.name.toLowerCase())) {
          mentionedIngredients.push(ing.id);
          quantities[ing.id] = {
            quantity: ing.quantity,
            unit: ing.unit,
          };
        }
      });

      // Enhance instruction text to include units for mentioned ingredients
      if (mentionedIngredients.length > 0) {
        stepText = enhanceInstructionWithUnits(stepText, ingredients);
      }

      return {
        step: stepNumber,
        text: stepText,
        ingredients: mentionedIngredients,
        quantities: Object.keys(quantities).length > 0 ? quantities : undefined,
        duration: null,
      };
    });

  // If no instructions, create a placeholder
  if (instructionSteps.length === 0) {
    instructionSteps.push({
      step: 1,
      text: 'Follow the recipe instructions from the source.',
      ingredients: [],
      duration: null,
    });
  }

  // Calculate total time
  const totalTime = (externalRecipe.prepTime || 0) + (externalRecipe.cookTime || 0);
  const prepTime = externalRecipe.prepTime || 0;
  const cookTime = externalRecipe.cookTime || 0;

  // Estimate difficulty based on time and ingredient count
  let difficulty: 'easy' | 'medium' | 'hard' = 'medium';
  if (totalTime < 30 && ingredients.length < 5) {
    difficulty = 'easy';
  } else if (totalTime > 60 || ingredients.length > 10) {
    difficulty = 'hard';
  }

  // Transform nutrition (per serving)
  const servings = externalRecipe.servings || 4;
  const nutrition = externalRecipe.nutrition
    ? {
        perServing: {
          calories: Math.round((externalRecipe.nutrition.calories || 0) / servings),
          protein: Math.round(((externalRecipe.nutrition.protein || 0) / servings) * 10) / 10,
          carbs: Math.round(((externalRecipe.nutrition.carbs || 0) / servings) * 10) / 10,
          fat: Math.round(((externalRecipe.nutrition.fat || 0) / servings) * 10) / 10,
        },
      }
    : {
        perServing: {
          calories: 0,
          protein: 0,
          carbs: 0,
          fat: 0,
        },
      };

  return {
    title: externalRecipe.title,
    description: externalRecipe.description || '',
    baseServings: servings,
    prepTime,
    cookTime,
    difficulty,
    cuisine: externalRecipe.cuisine || '',
    category: externalRecipe.category || '',
    ingredients,
    instructions: {
      detailed: instructionSteps.map((step) => ({
        ...step,
        text: `${step.text}`, // Include quantities in text for detailed
      })),
      shortened: instructionSteps.map((step) => ({
        ...step,
        text: step.text.substring(0, 150), // Shorter version
      })),
    },
    nutrition,
  };
}

/**
 * Transform multiple external recipes
 */
export function transformExternalRecipes(
  externalRecipes: ExternalRecipe[]
): ProcessedRecipeInput[] {
  return externalRecipes.map((recipe, index) => transformExternalRecipe(recipe, index * 100));
}

