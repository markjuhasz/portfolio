"use client";

import { useState } from "react";
import { InterviewDetailHeader } from "@web/components/interview-detail-header";
import { InterviewDetailContent } from "./interview-detail-content";
import type { TranscriptCodingFilterPayload } from "@web/lib/interview-transcript-code-filter";
import type { TranscriptSegmentView } from "./interview-transcript";
import type { ChunkRow } from "./interview-chunks-list";
import type { CodebookOption, CodeOption } from "./interview-manual-chunk-modal";

type Highlight = {
  id: string;
  quoteText: string;
  createdAt: Date | string;
  startCharIndex?: number | null;
  endCharIndex?: number | null;
};

type Props = {
  interviewId: string;
  spaceId: string;
  projectId: string;
  initialTitle: string | null;
  /** Shown as the page title when `initialTitle` is empty (date + participants). */
  draftDisplayLabel: string;
  initialSummaryText: string | null;
  /** Server `updatedAt` at page load; used to detect async summary job completion when `summary=queued`. */
  interviewUpdatedAt: string;
  participantDisplayName: string | null;
  status: string;
  transcriptText: string | null;
  transcriptSegments: TranscriptSegmentView[];
  highlights: Highlight[];
  addHighlight: (formData: FormData) => Promise<void>;
  deleteHighlight: (formData: FormData) => Promise<void>;
  importForm: React.ReactNode;
  transcriptReplaceForm: React.ReactNode | null;
  summaryQueued?: boolean;
  summaryUnavailable?: boolean;
  analyzeQueued?: boolean;
  analyzeUnavailable?: boolean;
  highlightsQueued?: boolean;
  highlightsUnavailable?: boolean;
  transcriptCodingFilter: TranscriptCodingFilterPayload;
  renameInterview: (formData: FormData) => Promise<void>;
  renameTranscriptSpeaker: (formData: FormData) => Promise<void>;
  updateInterviewSummary: (formData: FormData) => Promise<void>;
  analysisChunks: ChunkRow[];
  interviewCoding: {
    codebooks: CodebookOption[];
    codes: CodeOption[];
    defaultCodebookId: string | null;
  };
  deleteAnalysisChunk: (formData: FormData) => Promise<void>;
  applyTranscriptSpeakerLlmAugment: (formData: FormData) => Promise<void>;
  showTranscriptSpeakerLlmAugment: boolean;
};

export function InterviewDetailShell({
  interviewId,
  spaceId,
  projectId,
  initialTitle,
  draftDisplayLabel,
  initialSummaryText,
  interviewUpdatedAt,
  participantDisplayName,
  status,
  transcriptText,
  transcriptSegments,
  highlights,
  addHighlight,
  deleteHighlight,
  importForm,
  transcriptReplaceForm,
  summaryQueued,
  summaryUnavailable,
  analyzeQueued,
  analyzeUnavailable,
  highlightsQueued,
  highlightsUnavailable,
  transcriptCodingFilter,
  renameInterview,
  renameTranscriptSpeaker,
  updateInterviewSummary,
  analysisChunks,
  interviewCoding,
  deleteAnalysisChunk,
  applyTranscriptSpeakerLlmAugment,
  showTranscriptSpeakerLlmAugment
}: Props) {
  const [isEditMode, setIsEditMode] = useState(false);

  return (
    <>
      <InterviewDetailHeader
        interviewId={interviewId}
        spaceId={spaceId}
        projectId={projectId}
        initialTitle={initialTitle}
        draftDisplayLabel={draftDisplayLabel}
        initialSummaryText={initialSummaryText}
        participantDisplayName={participantDisplayName}
        status={status}
        renameInterview={renameInterview}
        updateInterviewSummary={updateInterviewSummary}
        isEditMode={isEditMode}
        onEditModeChange={setIsEditMode}
      />
      <InterviewDetailContent
        transcriptText={transcriptText}
        transcriptSegments={transcriptSegments}
        highlights={highlights}
        interviewId={interviewId}
        spaceId={spaceId}
        projectId={projectId}
        addHighlight={addHighlight}
        deleteHighlight={deleteHighlight}
        renameTranscriptSpeaker={renameTranscriptSpeaker}
        importForm={importForm}
        transcriptReplaceForm={transcriptReplaceForm}
        summaryQueued={summaryQueued}
        summaryUnavailable={summaryUnavailable}
        analyzeQueued={analyzeQueued}
        analyzeUnavailable={analyzeUnavailable}
        interviewUpdatedAt={interviewUpdatedAt}
        highlightsQueued={highlightsQueued}
        highlightsUnavailable={highlightsUnavailable}
        transcriptCodingFilter={transcriptCodingFilter}
        isEditMode={isEditMode}
        analysisChunks={analysisChunks}
        interviewCoding={interviewCoding}
        deleteAnalysisChunk={deleteAnalysisChunk}
        applyTranscriptSpeakerLlmAugment={applyTranscriptSpeakerLlmAugment}
        showTranscriptSpeakerLlmAugment={showTranscriptSpeakerLlmAugment}
      />
    </>
  );
}

