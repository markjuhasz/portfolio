import { z } from 'zod';
import type { PantryLocation } from '@/lib/types/database';

/** Display order on the storage page (filters + sections). */
export const PANTRY_LOCATION_ORDER: PantryLocation[] = [
  'fridge',
  'pantry',
  'freezer',
  'herbs_spices',
  'other',
];

export const PANTRY_LOCATION_LABEL: Record<PantryLocation, string> = {
  fridge: 'Fridge',
  pantry: 'Pantry',
  freezer: 'Freezer',
  herbs_spices: 'Herbs & spices',
  other: 'Other',
};

export function formatPantryLocation(loc: PantryLocation): string {
  return PANTRY_LOCATION_LABEL[loc] ?? loc;
}

/** Zod schema — keep in sync with Postgres `pantry_location` enum. */
export const zPantryLocation = z.enum([
  'fridge',
  'freezer',
  'pantry',
  'herbs_spices',
  'other',
]);
