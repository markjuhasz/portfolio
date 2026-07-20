import { notifyPreferencesChanged } from '@/lib/app-preferences';
import type { DiscoverDietKey } from '@/lib/discover/types';

const DISCOVERY_PREFS_KEY = 'wft:discoveryPrefsV1';

export type DiscoveryPreferences = {
  dietary: Partial<Record<DiscoverDietKey, boolean>>;
};

/** SSR-safe default for initial React state (must match `getDiscoveryPreferences()` on the server). */
export const DEFAULT_DISCOVERY_PREFERENCES: DiscoveryPreferences = {
  dietary: {},
};

function normalizeDietary(
  input: Partial<Record<DiscoverDietKey, boolean>> | undefined
): Partial<Record<DiscoverDietKey, boolean>> {
  return Object.fromEntries(
    Object.entries(input || {}).filter((entry): entry is [DiscoverDietKey, boolean] =>
      typeof entry[1] === 'boolean'
    )
  ) as Partial<Record<DiscoverDietKey, boolean>>;
}

export function getDiscoveryPreferences(): DiscoveryPreferences {
  if (typeof window === 'undefined') return DEFAULT_DISCOVERY_PREFERENCES;
  try {
    const raw = localStorage.getItem(DISCOVERY_PREFS_KEY);
    if (!raw) return DEFAULT_DISCOVERY_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<DiscoveryPreferences>;
    return {
      dietary: normalizeDietary(parsed.dietary),
    };
  } catch {
    return DEFAULT_DISCOVERY_PREFERENCES;
  }
}

export function setDiscoveryPreferences(next: DiscoveryPreferences): void {
  if (typeof window === 'undefined') return;
  const normalized: DiscoveryPreferences = {
    dietary: normalizeDietary(next.dietary),
  };
  localStorage.setItem(DISCOVERY_PREFS_KEY, JSON.stringify(normalized));
  notifyPreferencesChanged();
}
