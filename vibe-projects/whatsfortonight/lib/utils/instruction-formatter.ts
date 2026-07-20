import { InstructionStep } from '@/lib/types/recipe';
import { scaleInstructions } from './portion-calculator';

export function formatInstructionsForDisplay(
  instructions: InstructionStep[],
  baseServings: number,
  currentServings: number,
  useShortened: boolean = true
): InstructionStep[] {
  // For now, we'll use the shortened instructions by default
  // This can be extended to toggle between detailed and shortened
  const selectedInstructions = instructions;

  // Scale instructions based on current servings
  return scaleInstructions(selectedInstructions, baseServings, currentServings);
}

