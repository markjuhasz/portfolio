import { describe, expect, it } from 'vitest';
import { packsNeeded, parseRetailerPackSize } from './pack-quantity';

describe('packsNeeded', () => {
  it('reconciles g to kg (same family, different unit)', () => {
    const r = packsNeeded(400, 'g', 1, 'kg');
    expect(r.reconciled).toBe(true);
    expect(r.packs).toBe(1);
  });

  it('rounds up when need exceeds pack', () => {
    const r = packsNeeded(2.5, 'kg', 500, 'g');
    expect(r.reconciled).toBe(true);
    expect(r.packs).toBe(5);
  });

  it('handles volume dl ↔ l', () => {
    const r = packsNeeded(3, 'dl', 1, 'l');
    expect(r.reconciled).toBe(true);
    expect(r.packs).toBe(1);
  });

  it('rounds up ml to 330ml cans', () => {
    const r = packsNeeded(1, 'l', 330, 'ml');
    expect(r.reconciled).toBe(true);
    expect(r.packs).toBe(4);
  });

  it('passes through piece/count', () => {
    const r = packsNeeded(3, 'piece', 1, 'db');
    expect(r.reconciled).toBe(true);
    expect(r.packs).toBe(3);
  });

  it('refuses incompatible families', () => {
    const r = packsNeeded(200, 'g', 1, 'l');
    expect(r.reconciled).toBe(false);
    expect(r.packs).toBe(1);
  });

  it('refuses when pack size missing', () => {
    const r = packsNeeded(200, 'g', null, 'g');
    expect(r.reconciled).toBe(false);
    expect(r.packs).toBe(1);
  });

  it('refuses unknown unit', () => {
    const r = packsNeeded(1, 'cup', 500, 'g');
    expect(r.reconciled).toBe(false);
    expect(r.packs).toBe(1);
  });

  it('always returns at least 1 pack', () => {
    const r = packsNeeded(50, 'g', 1, 'kg');
    expect(r.reconciled).toBe(true);
    expect(r.packs).toBe(1);
  });
});

describe('parseRetailerPackSize', () => {
  it('parses "500 g"', () => {
    expect(parseRetailerPackSize('500 g', null)).toEqual({ size: 500, unit: 'g' });
  });

  it('parses comma decimals', () => {
    expect(parseRetailerPackSize('1,5 kg', null)).toEqual({ size: 1.5, unit: 'kg' });
  });

  it('falls back to unit column when pack_size has only a number', () => {
    expect(parseRetailerPackSize('500', 'g')).toEqual({ size: 500, unit: 'g' });
  });

  it('parses HU darab (db)', () => {
    expect(parseRetailerPackSize('6 db', null)).toEqual({ size: 6, unit: 'db' });
  });

  it('returns null when pack_size missing', () => {
    expect(parseRetailerPackSize(null, 'g')).toBeNull();
  });
});
