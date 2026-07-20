/**
 * Queued worker segmentation (Redis + LM) applies only for counts in this inclusive range.
 * Exactly two speakers — use line‑based import (prefixes / Participant N); no worker queue.
 */
export const SPEAKER_SEGMENTATION_QUEUE_MIN = 3;
export const SPEAKER_SEGMENTATION_QUEUE_MAX = 12;
