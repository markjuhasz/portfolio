const truthy = new Set(["1", "true", "yes", "on"]);

function parseTruthy(value: string | undefined | null): boolean {
  if (value == null) return false;
  return truthy.has(value.trim().toLowerCase());
}

/**
 * Safe/manual-only runtime mode:
 * - prevents third-party AI processing paths
 * - intended for locked-down or privacy-sensitive deployments
 */
export function isSafeLocalModeEnabled(): boolean {
  return parseTruthy(process.env.SAFE_LOCAL_MODE);
}

/**
 * Client-safe mirror for UI-only toggles.
 */
export function isSafeLocalModeEnabledClient(): boolean {
  return parseTruthy(process.env.NEXT_PUBLIC_SAFE_LOCAL_MODE);
}
