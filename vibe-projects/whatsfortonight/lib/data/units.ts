// List of measurement units for fridge items
// Ordered by frequency of use (most common first)
// Format: { value: string, label: string, frequency: number }

export interface Unit {
  value: string;
  label: string;
  frequency: number;
}

export const UNITS: Unit[] = [
  // Temperature (oven / thermometers)
  { value: '°F', label: '°F (Fahrenheit)', frequency: 92 },
  { value: '°C', label: '°C (Celsius)', frequency: 91 },
  { value: 'fahrenheit', label: 'Fahrenheit', frequency: 90 },
  { value: 'celsius', label: 'Celsius', frequency: 89 },
  { value: 'F', label: 'F', frequency: 88 },
  { value: 'C', label: 'C', frequency: 87 },
  // Most frequent units (weight)
  { value: 'kg', label: 'kg', frequency: 100 },
  { value: 'grams', label: 'grams', frequency: 95 },
  { value: 'g', label: 'g', frequency: 90 },
  
  // Most frequent units (count/quantity)
  { value: 'pieces', label: 'pieces', frequency: 85 },
  { value: 'piece', label: 'piece', frequency: 80 },
  { value: 'pcs', label: 'pcs', frequency: 75 },
  
  // Most frequent units (volume - metric)
  { value: 'ml', label: 'ml', frequency: 70 },
  { value: 'liters', label: 'liters', frequency: 65 },
  { value: 'l', label: 'l', frequency: 60 },
  
  // Most frequent units (volume - cooking)
  { value: 'cups', label: 'cups', frequency: 55 },
  { value: 'cup', label: 'cup', frequency: 50 },
  { value: 'tablespoons', label: 'tablespoons', frequency: 45 },
  { value: 'tbsp', label: 'tbsp', frequency: 43 },
  { value: 'teaspoons', label: 'teaspoons', frequency: 40 },
  { value: 'tsp', label: 'tsp', frequency: 38 },
  
  // Weight variations
  { value: 'kilograms', label: 'kilograms', frequency: 35 },
  { value: 'pounds', label: 'pounds', frequency: 30 },
  { value: 'lbs', label: 'lbs', frequency: 28 },
  { value: 'oz', label: 'oz', frequency: 25 },
  { value: 'ounces', label: 'ounces', frequency: 23 },
  
  // Volume variations
  { value: 'milliliters', label: 'milliliters', frequency: 20 },
  { value: 'fluid ounces', label: 'fluid ounces', frequency: 18 },
  { value: 'fl oz', label: 'fl oz', frequency: 16 },
  { value: 'pints', label: 'pints', frequency: 15 },
  { value: 'pt', label: 'pt', frequency: 14 },
  { value: 'quarts', label: 'quarts', frequency: 12 },
  { value: 'qt', label: 'qt', frequency: 11 },
  { value: 'gallons', label: 'gallons', frequency: 10 },
  { value: 'gal', label: 'gal', frequency: 9 },
  
  // Cooking measurements
  { value: 'pinch', label: 'pinch', frequency: 8 },
  { value: 'dash', label: 'dash', frequency: 7 },
  { value: 'drops', label: 'drops', frequency: 6 },
  { value: 'slices', label: 'slices', frequency: 5 },
  { value: 'slice', label: 'slice', frequency: 4 },
  
  // Other common units
  { value: 'bunch', label: 'bunch', frequency: 3 },
  { value: 'bunches', label: 'bunches', frequency: 2 },
  { value: 'head', label: 'head', frequency: 2 },
  { value: 'heads', label: 'heads', frequency: 1 },
  { value: 'clove', label: 'clove', frequency: 2 },
  { value: 'cloves', label: 'cloves', frequency: 1 },
  { value: 'bulb', label: 'bulb', frequency: 1 },
  { value: 'bulbs', label: 'bulbs', frequency: 1 },
  { value: 'stalk', label: 'stalk', frequency: 1 },
  { value: 'stalks', label: 'stalks', frequency: 1 },
  { value: 'sprig', label: 'sprig', frequency: 1 },
  { value: 'sprigs', label: 'sprigs', frequency: 1 },
  { value: 'can', label: 'can', frequency: 1 },
  { value: 'cans', label: 'cans', frequency: 1 },
  { value: 'bottle', label: 'bottle', frequency: 1 },
  { value: 'bottles', label: 'bottles', frequency: 1 },
  { value: 'package', label: 'package', frequency: 1 },
  { value: 'packages', label: 'packages', frequency: 1 },
  { value: 'box', label: 'box', frequency: 1 },
  { value: 'boxes', label: 'boxes', frequency: 1 },
  { value: 'bag', label: 'bag', frequency: 1 },
  { value: 'bags', label: 'bags', frequency: 1 },
];

// Helper function to get units sorted by frequency (already sorted in array)
export function getUnitsSortedByFrequency(): Unit[] {
  return [...UNITS].sort((a, b) => b.frequency - a.frequency);
}

// Helper function to get unit values only
export function getUnitValues(): string[] {
  return UNITS.map(unit => unit.value);
}

