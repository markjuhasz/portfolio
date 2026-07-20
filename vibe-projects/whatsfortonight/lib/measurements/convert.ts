import { gramsPerMlForIngredient } from './density-hints';
import {
  canonicalUnitKey,
  displayLabelForUnit,
  measurementFamily,
} from './normalize';
import type { ConvertMeasurementResult, MeasurementFamily } from './types';

const ML_PER_CUP_US = 240;
const ML_PER_TBSP_US = 15;
const ML_PER_TSP_US = 5;
const ML_PER_FLOZ_US = 29.5735295625;
const ML_PER_PT_US = 473.176473;
const ML_PER_QT_US = 946.352946;
const ML_PER_GAL_US = 3785.411784;

const G_PER_KG = 1000;
const G_PER_LB = 453.59237;
const G_PER_OZ = 28.349523125;

function toMl(qty: number, key: string): number | null {
  switch (key) {
    case 'ml':
      return qty;
    case 'l':
      return qty * 1000;
    case 'cl':
      return qty * 10;
    case 'dl':
      return qty * 100;
    case 'cup':
      return qty * ML_PER_CUP_US;
    case 'tbsp':
      return qty * ML_PER_TBSP_US;
    case 'tsp':
      return qty * ML_PER_TSP_US;
    case 'fl_oz':
      return qty * ML_PER_FLOZ_US;
    case 'pt':
      return qty * ML_PER_PT_US;
    case 'qt':
      return qty * ML_PER_QT_US;
    case 'gal':
      return qty * ML_PER_GAL_US;
    default:
      return null;
  }
}

function fromMl(ml: number, key: string): number | null {
  switch (key) {
    case 'ml':
      return ml;
    case 'l':
      return ml / 1000;
    case 'cl':
      return ml / 10;
    case 'dl':
      return ml / 100;
    case 'cup':
      return ml / ML_PER_CUP_US;
    case 'tbsp':
      return ml / ML_PER_TBSP_US;
    case 'tsp':
      return ml / ML_PER_TSP_US;
    case 'fl_oz':
      return ml / ML_PER_FLOZ_US;
    case 'pt':
      return ml / ML_PER_PT_US;
    case 'qt':
      return ml / ML_PER_QT_US;
    case 'gal':
      return ml / ML_PER_GAL_US;
    default:
      return null;
  }
}

function toG(qty: number, key: string): number | null {
  switch (key) {
    case 'g':
      return qty;
    case 'kg':
      return qty * G_PER_KG;
    case 'oz':
      return qty * G_PER_OZ;
    case 'lb':
      return qty * G_PER_LB;
    default:
      return null;
  }
}

function fromG(g: number, key: string): number | null {
  switch (key) {
    case 'g':
      return g;
    case 'kg':
      return g / G_PER_KG;
    case 'oz':
      return g / G_PER_OZ;
    case 'lb':
      return g / G_PER_LB;
    default:
      return null;
  }
}

export function formatQuantity(n: number): string {
  if (!Number.isFinite(n)) return String(n);
  const rounded = Math.round(n * 1000) / 1000;
  if (Math.abs(rounded - Math.round(rounded)) < 1e-9) {
    return String(Math.round(rounded));
  }
  return String(parseFloat(rounded.toFixed(3)).toString());
}

export function familiesCompatible(
  fromFam: MeasurementFamily,
  toFam: MeasurementFamily
): boolean {
  if (fromFam === 'unknown' || toFam === 'unknown') return false;
  if (fromFam === toFam) return true;
  if (fromFam === 'temperature' || toFam === 'temperature') {
    return false;
  }
  if (
    (fromFam === 'volume' && toFam === 'mass') ||
    (fromFam === 'mass' && toFam === 'volume')
  ) {
    return true;
  }
  return false;
}

export function canConvertUnits(fromUnit: string, toUnit: string): boolean {
  const fk = canonicalUnitKey(fromUnit);
  const tk = canonicalUnitKey(toUnit);
  if (!fk || !tk) return false;
  if (fk === tk) return true;
  const ff = measurementFamily(fromUnit);
  const tf = measurementFamily(toUnit);
  return familiesCompatible(ff, tf);
}

function fahrenheitToCelsius(f: number): number {
  return ((f - 32) * 5) / 9;
}

function celsiusToFahrenheit(c: number): number {
  return (c * 9) / 5 + 32;
}

export function convertMeasurement(
  quantity: number,
  fromUnit: string,
  toUnit: string,
  opts?: { ingredientName?: string }
): ConvertMeasurementResult | null {
  if (!Number.isFinite(quantity)) return null;
  const fk = canonicalUnitKey(fromUnit);
  const tk = canonicalUnitKey(toUnit);
  if (!fk || !tk) return null;
  if (fk === tk) {
    return { quantity, unit: displayLabelForUnit(tk) };
  }

  const ff = measurementFamily(fromUnit);
  const tf = measurementFamily(toUnit);

  if (ff === 'temperature' && tf === 'temperature') {
    if (fk === 'fahrenheit' && tk === 'celsius') {
      return {
        quantity: fahrenheitToCelsius(quantity),
        unit: displayLabelForUnit('celsius'),
      };
    }
    if (fk === 'celsius' && tk === 'fahrenheit') {
      return {
        quantity: celsiusToFahrenheit(quantity),
        unit: displayLabelForUnit('fahrenheit'),
      };
    }
    return null;
  }

  if (ff === 'count' || tf === 'count') {
    if (ff === tf && fk === tk) {
      return { quantity, unit: displayLabelForUnit(tk) };
    }
    return null;
  }

  if (ff === tf && ff === 'volume') {
    const ml = toMl(quantity, fk);
    if (ml == null) return null;
    const out = fromMl(ml, tk);
    if (out == null) return null;
    return { quantity: out, unit: displayLabelForUnit(tk) };
  }

  if (ff === tf && ff === 'mass') {
    const g = toG(quantity, fk);
    if (g == null) return null;
    const out = fromG(g, tk);
    if (out == null) return null;
    return { quantity: out, unit: displayLabelForUnit(tk) };
  }

  const density = gramsPerMlForIngredient(opts?.ingredientName);
  const approx = true;

  if (ff === 'volume' && tf === 'mass') {
    const ml = toMl(quantity, fk);
    if (ml == null) return null;
    const g = ml * density;
    const out = fromG(g, tk);
    if (out == null) return null;
    return { quantity: out, unit: displayLabelForUnit(tk), approximate: approx };
  }

  if (ff === 'mass' && tf === 'volume') {
    const g0 = toG(quantity, fk);
    if (g0 == null) return null;
    const ml = g0 / density;
    const out = fromMl(ml, tk);
    if (out == null) return null;
    return { quantity: out, unit: displayLabelForUnit(tk), approximate: approx };
  }

  return null;
}

/** Target units offered for a given source unit (same family + cross with density). */
export function suggestedTargetUnits(fromUnit: string): string[] {
  const ff = measurementFamily(fromUnit);
  const fk = canonicalUnitKey(fromUnit);
  const volume = ['ml', 'l', 'dl', 'cl', 'cup', 'tbsp', 'tsp', 'fl_oz', 'pt', 'qt', 'gal'];
  const mass = ['g', 'kg', 'oz', 'lb'];
  if (ff === 'temperature') {
    if (fk === 'fahrenheit') return ['celsius'];
    if (fk === 'celsius') return ['fahrenheit'];
    return [];
  }
  if (ff === 'volume') {
    return volume.filter((u) => u !== fk);
  }
  if (ff === 'mass') {
    return mass.filter((u) => u !== fk);
  }
  if (ff === 'count') {
    return fk === 'pcs' ? [] : ['pcs'];
  }
  return [...volume, ...mass];
}
