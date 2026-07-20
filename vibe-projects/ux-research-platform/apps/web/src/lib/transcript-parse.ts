/** Re-export shared transcript parsing (worker uses the same implementation). */
export {
  mergeAdjacentSameSpeakerSegments,
  parseTranscriptWordTimestampLines,
  parseTranscriptWithSpeakers,
  reconstructRedactedText,
  uniqueSpeakerLabels,
  segmentBodyRangesInFull,
  splitWordTimestampSpeakerRest,
  type ParsedTranscriptSegment,
  type ParseTranscriptOptions
} from "@ux-platform/transcript-parse";
