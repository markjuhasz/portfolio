export const TRIGGER_PHRASE =
  'Wonder if the computer\u2019s finished its run. It was due about now.'

export const FINAL_PHRASE = 'Overhead, without any fuss, the stars were going out.'

/** Where the final cascade begins — sky, song, trigger, Chuck, Look. */
export const LAST_LINES_START_MARKER = 'The sky overhead was perfectly clear'

/** Nothing fades until this long after the trigger line enters the viewport. */
export const TRIGGER_START_DELAY_MS = 10_000

/** Random fade window for everything before the final cascade. */
export const FADE_SPREAD_MS = 58_000

/** When the last-lines cascade begins (after start delay). */
export const LAST_LINES_BASE_DELAY_MS = 42_000

/** Ms between each pair-of-lines wave (top → bottom). */
export const LAST_LINES_PAIR_INTERVAL_MS = 5_500

/** Random spread within each pair (same flicker feel as the rest). */
export const LAST_LINES_PAIR_RANDOM_MS = 3_400

/** Per-letter flicker before settling to background (ms). */
export const FADE_FLICKER_MS = 1_400

/** Placeholder delay in build — replaced after line measurement. */
export const LAST_LINES_DELAY_PENDING = -1
