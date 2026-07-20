const STORAGE_KEY =
  "ux-research-platform.command-palette.recent-actions-v1";

/** How many action rows to show when the palette opens (empty query). */
export const RECENT_ACTIONS_DISPLAY = 4;

const MAX_STORED = 24;

export function readRecentActionIds(): string[] {
  if (typeof window === "undefined") {
    return [];
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter((x): x is string => typeof x === "string");
  } catch {
    return [];
  }
}

export function recordPaletteAction(commandId: string): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    const prev = readRecentActionIds().filter(id => id !== commandId);
    const next = [commandId, ...prev].slice(0, MAX_STORED);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* quota / private mode */
  }
}

/** Sections whose commands count as palette “actions” for recency. */
const ACTION_SECTIONS = new Set([
  "Create",
  "Workbench",
  "UI",
  "Recent actions"
]);

export function shouldRecordPaletteAction(section: string): boolean {
  return ACTION_SECTIONS.has(section);
}
