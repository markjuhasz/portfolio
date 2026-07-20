"use client";

import { useState } from "react";
import { FeedbackSessionHeader } from "@web/components/feedback-session-header";
import { FeedbackSessionDetail } from "./feedback-session-detail";
import type { TranscriptCodingFilterPayload } from "@web/lib/interview-transcript-code-filter";
import type { ChunkRow } from "../../../interviews/[interviewId]/interview-chunks-list";
import type { CodebookOption, CodeOption } from "../../../interviews/[interviewId]/interview-manual-chunk-modal";
import {
  addFeedbackHighlight,
  deleteFeedbackAnalysisChunk,
  deleteFeedbackHighlight,
  renameFeedbackItem,
  updateFeedbackSummary
} from "./feedback-session-actions";

type Highlight = {
  id: string;
  quoteText: string;
  createdAt: Date | string;
};

type Props = {
  feedbackItemId: string;
  spaceId: string;
  projectId: string;
  initialTitle: string | null;
  draftDisplayLabel: string;
  initialSummaryText: string | null;
  feedbackUpdatedAt: string;
  bodyText: string;
  highlights: Highlight[];
  summaryQueued?: boolean;
  summaryUnavailable?: boolean;
  analyzeQueued?: boolean;
  analyzeUnavailable?: boolean;
  highlightsQueued?: boolean;
  highlightsUnavailable?: boolean;
  analysisChunks: ChunkRow[];
  sessionCoding: {
    codebooks: CodebookOption[];
    codes: CodeOption[];
    defaultCodebookId: string | null;
  };
  transcriptCodingFilter: TranscriptCodingFilterPayload;
};

export function FeedbackSessionShell({
  feedbackItemId,
  spaceId,
  projectId,
  initialTitle,
  draftDisplayLabel,
  initialSummaryText,
  feedbackUpdatedAt,
  bodyText,
  highlights,
  summaryQueued,
  summaryUnavailable,
  analyzeQueued,
  analyzeUnavailable,
  highlightsQueued,
  highlightsUnavailable,
  analysisChunks,
  sessionCoding,
  transcriptCodingFilter
}: Props) {
  const [isEditMode, setIsEditMode] = useState(false);

  return (
    <div className="flex flex-1 flex-col gap-6">
      <FeedbackSessionHeader
        feedbackItemId={feedbackItemId}
        spaceId={spaceId}
        projectId={projectId}
        initialTitle={initialTitle}
        draftDisplayLabel={draftDisplayLabel}
        initialSummaryText={initialSummaryText}
        renameFeedbackItem={renameFeedbackItem}
        updateFeedbackSummary={updateFeedbackSummary}
        isEditMode={isEditMode}
        onEditModeChange={setIsEditMode}
      />
      <FeedbackSessionDetail
        feedbackItemId={feedbackItemId}
        spaceId={spaceId}
        projectId={projectId}
        bodyText={bodyText}
        feedbackUpdatedAt={feedbackUpdatedAt}
        highlights={highlights}
        addFeedbackHighlight={addFeedbackHighlight}
        deleteFeedbackHighlight={deleteFeedbackHighlight}
        deleteFeedbackAnalysisChunk={deleteFeedbackAnalysisChunk}
        summaryQueued={summaryQueued}
        summaryUnavailable={summaryUnavailable}
        analyzeQueued={analyzeQueued}
        analyzeUnavailable={analyzeUnavailable}
        highlightsQueued={highlightsQueued}
        highlightsUnavailable={highlightsUnavailable}
        analysisChunks={analysisChunks}
        sessionCoding={sessionCoding}
        transcriptCodingFilter={transcriptCodingFilter}
        isEditMode={isEditMode}
      />
    </div>
  );
}
