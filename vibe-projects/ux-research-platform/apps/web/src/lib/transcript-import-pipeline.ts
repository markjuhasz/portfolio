import {
  mergeAdjacentSameSpeakerSegments,
  parseTranscriptWordTimestampLines,
  parseTranscriptWithSpeakers,
  reconstructRedactedText,
  type ParsedTranscriptSegment
} from "@web/lib/transcript-parse";

/**
 * Blocks with no detected `Speaker:` turn get `Participant 1`, `Participant 2`, … in order.
 * Parsed labels from line prefixes are kept as-is. Optional AI speaker refinement runs from the transcript page
 * after import — see `applyTranscriptSpeakerLlmAugment`.
 */
function assignParticipantLabelsToNullSpeakers(segments: ParsedTranscriptSegment[]): ParsedTranscriptSegment[] {
  let n = 0;
  return segments.map((seg) => {
    const label = seg.speakerLabel?.trim();
    if (label) return seg;
    n += 1;
    return { ...seg, speakerLabel: `Participant ${n}` };
  });
}

export function parseTranscriptForImport(
  raw: string,
  options?: {
    participantCountHint?: number | null;
    /** Microsoft Word style `HH:MM:SS Speaker …` lines; merges consecutive same speaker. */
    wordTimestampTranscript?: boolean;
  }
): {
  segments: ParsedTranscriptSegment[];
  redactedText: string;
} {
  const trimmed = raw.trim();
  if (options?.wordTimestampTranscript) {
    let segments = parseTranscriptWordTimestampLines(trimmed);
    segments = mergeAdjacentSameSpeakerSegments(segments);
    segments = assignParticipantLabelsToNullSpeakers(segments);
    return { segments, redactedText: reconstructRedactedText(segments) };
  }
  const singleSpeaker = options?.participantCountHint === 1;
  let { segments } = parseTranscriptWithSpeakers(trimmed, {
    detectSpeakerPrefixes: !singleSpeaker
  });
  segments = assignParticipantLabelsToNullSpeakers(segments);
  const redactedText = reconstructRedactedText(segments);
  return { segments, redactedText };
}
