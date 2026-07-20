import { describe, expect, it } from 'vitest';
import { convertMeasurement } from './convert';
import { canonicalUnitKey, measurementFamily } from './normalize';

describe('convertMeasurement', () => {
  it('converts 2 cups to ml', () => {
    const r = convertMeasurement(2, 'cup', 'ml');
    expect(r?.unit).toBe('ml');
    expect(r?.quantity).toBeCloseTo(480, 5);
  });

  it('converts 1 tbsp to ml', () => {
    const r = convertMeasurement(1, 'tbsp', 'ml');
    expect(r?.quantity).toBeCloseTo(15, 5);
  });

  it('converts 500 g to kg', () => {
    const r = convertMeasurement(500, 'g', 'kg');
    expect(r?.quantity).toBeCloseTo(0.5, 5);
    expect(r?.unit).toBe('kg');
  });

  it('converts cup to grams for water-like ingredient', () => {
    const r = convertMeasurement(1, 'cup', 'g', { ingredientName: 'water' });
    expect(r?.approximate).toBe(true);
    expect(r?.quantity).toBeCloseTo(240, 1);
  });

  it('converts cup to grams for flour with lower density', () => {
    const r = convertMeasurement(1, 'cup', 'g', { ingredientName: 'all-purpose flour' });
    expect(r?.approximate).toBe(true);
    expect(r?.quantity).toBeLessThan(200);
    expect(r?.quantity).toBeGreaterThan(100);
  });

  it('converts Fahrenheit to Celsius', () => {
    const r = convertMeasurement(212, 'F', 'celsius');
    expect(r?.quantity).toBeCloseTo(100, 5);
    expect(r?.unit).toBe('°C');
  });

  it('converts Celsius to Fahrenheit', () => {
    const r = convertMeasurement(0, 'celsius', 'F');
    expect(r?.quantity).toBeCloseTo(32, 5);
    expect(r?.unit).toBe('°F');
  });

  it('normalizes item-like count units to pcs', () => {
    expect(canonicalUnitKey('item')).toBe('pcs');
    expect(canonicalUnitKey('1 item')).toBe('pcs');
    expect(measurementFamily('1 item')).toBe('count');
  });

  it('treats item and pcs as the same count unit', () => {
    const r = convertMeasurement(2, 'item', 'pcs');
    expect(r).toEqual({ quantity: 2, unit: 'pcs' });
  });
});
