/** Highlight row shape for Pro workbench (SSR + batch API merge). */
export type WorkbenchHighlight = {
  id: string;
  quoteText: string;
  interviewId: string | null;
  transcriptSegmentId: string | null;
  startCharIndex: number | null;
  endCharIndex: number | null;
  interviewTitle: string | null;
  segmentSequenceIndex: number | null;
};
