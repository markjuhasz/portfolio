import { describe, expect, it } from 'vitest';
import { parseMeasurementSpans } from './parse';

describe('parseMeasurementSpans', () => {
  it('parses glued metric mass', () => {
    const s = parseMeasurementSpans('Add 400g pasta to boiling water');
    expect(s).toHaveLength(1);
    expect(s[0].quantity).toBe(400);
    expect(s[0].unitRaw.toLowerCase()).toBe('g');
  });

  it('parses spaced cups', () => {
    const s = parseMeasurementSpans('Mix 2 cups flour with 250 ml milk');
    expect(s.length).toBeGreaterThanOrEqual(2);
    const cups = s.find((x) => /cup/i.test(x.unitRaw));
    const ml = s.find((x) => x.unitRaw.toLowerCase() === 'ml');
    expect(cups?.quantity).toBe(2);
    expect(ml?.quantity).toBe(250);
  });

  it('does not treat minutes as a measurement unit', () => {
    const s = parseMeasurementSpans('Bake for 5 minutes at 180g heat');
    const minuteSpan = s.find((x) => /min/i.test(x.unitRaw));
    expect(minuteSpan).toBeUndefined();
  });

  it('parses oven temperature in Fahrenheit', () => {
    const s = parseMeasurementSpans('Preheat oven to 350 F');
    expect(s).toHaveLength(1);
    expect(s[0].quantity).toBe(350);
    expect(s[0].unitRaw).toMatch(/^f$/i);
  });

  it('parses Celsius with degree symbol', () => {
    const s = parseMeasurementSpans('Bake at 180\u00b0C for 20 minutes');
    const temp = s.find((x) => /°?\s*c$/i.test(x.unitRaw));
    expect(temp?.quantity).toBe(180);
  });
});
