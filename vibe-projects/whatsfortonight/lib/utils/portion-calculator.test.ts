import { describe, expect, it } from 'vitest';
import { scaleInstructionText } from './portion-calculator';

describe('scaleInstructionText', () => {
  it('scales inline recipe amounts but not oven temperature', () => {
    const text = 'Use 400 g flour and bake at 350 F for 30 minutes.';
    const scaled = scaleInstructionText(text, 4, 8);
    expect(scaled).toContain('800 g');
    expect(scaled).toContain('350 F');
  });
});
