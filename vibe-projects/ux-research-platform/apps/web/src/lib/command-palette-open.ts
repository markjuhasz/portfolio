/** Dispatched to open the global command palette (same as Quick menu). */
export const OPEN_COMMAND_PALETTE_EVENT = "uxrp:open-command-palette";

export function openCommandPalette(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(OPEN_COMMAND_PALETTE_EVENT));
}
