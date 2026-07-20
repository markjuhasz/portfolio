import { Ingredient, InstructionStep } from '@/lib/types/recipe';
import {
  canonicalUnitKey,
  formatQuantity,
  parseMeasurementSpans,
} from '@/lib/measurements';

export function calculateScaledQuantity(
  baseQuantity: number,
  baseServings: number,
  newServings: number
): number {
  const multiplier = newServings / baseServings;
  return Math.round(baseQuantity * multiplier * 100) / 100; // Round to 2 decimal places
}

export function scaleIngredients(
  ingredients: Ingredient[],
  baseServings: number,
  newServings: number
): Ingredient[] {
  if (baseServings === newServings) {
    return ingredients;
  }

  return ingredients.map((ingredient) => ({
    ...ingredient,
    quantity: calculateScaledQuantity(
      ingredient.quantity,
      baseServings,
      newServings
    ),
  }));
}

export function scaleInstructionText(
  text: string,
  baseServings: number,
  newServings: number
): string {
  if (baseServings === newServings) {
    return text;
  }

  const spans = parseMeasurementSpans(text);
  if (spans.length === 0) return text;

  const sorted = [...spans].sort((a, b) => a.start - b.start);
  let out = '';
  let cursor = 0;
  for (const s of sorted) {
    out += text.slice(cursor, s.start);
    const ck = canonicalUnitKey(s.unitRaw);
    if (ck === 'fahrenheit' || ck === 'celsius') {
      out += s.raw;
    } else {
      const scaledQuantity = calculateScaledQuantity(
        s.quantity,
        baseServings,
        newServings
      );
      const formatted = formatQuantity(scaledQuantity);
      out += s.raw.replace(/^(\d+(?:\.\d+)?)/, formatted);
    }
    cursor = s.end;
  }
  out += text.slice(cursor);
  return out;
}

export function scaleInstructions(
  instructions: InstructionStep[],
  baseServings: number,
  newServings: number
): InstructionStep[] {
  if (baseServings === newServings) {
    return instructions;
  }

  return instructions.map((instruction) => ({
    ...instruction,
    text: scaleInstructionText(instruction.text, baseServings, newServings),
    // Duration should never be scaled - time is fixed regardless of serving size
    duration: instruction.duration, // Preserve original duration
    quantities: instruction.quantities
      ? Object.entries(instruction.quantities).reduce(
          (acc, [ingredientId, quantityData]) => {
            acc[ingredientId] = {
              quantity: calculateScaledQuantity(
                quantityData.quantity,
                baseServings,
                newServings
              ),
              unit: quantityData.unit,
            };
            return acc;
          },
          {} as { [key: string]: { quantity: number; unit: string } }
        )
      : undefined,
  }));
}

