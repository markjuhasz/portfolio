import {
  getInterviewDraftLabel,
  participantNamesFromInterviewParticipants
} from "@web/lib/interview-draft-label";
import { buildTranscriptCodeFilterIndex } from "@web/lib/interview-transcript-code-filter";
import { prisma } from "@web/lib/prisma";
import { InterviewDetailShell } from "./interview-detail-shell";
import {
  importTranscript,
  applyTranscriptSpeakerLlmAugment,
  addHighlight,
  deleteHighlight,
  deleteAnalysisChunk,
  renameInterview,
  renameTranscriptSpeaker,
  updateInterviewSummary
} from "./interview-actions";
import { getChatCompletionEnv } from "@ai/chat-completion-env";
import { TranscriptImportFlow } from "./transcript-import-flow";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string; interviewId: string }>;
};

type Props = {
  params: PageParams["params"];
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

export default async function InterviewPage({ params, searchParams }: Props) {
  const { spaceId, projectId, interviewId } = await params;
  const search = await searchParams;
  const analyzeQueued = search?.analyze === "queued";
  const analyzeUnavailable = search?.analyze === "unavailable";
  const summaryQueued = search?.summary === "queued";
  const summaryUnavailable = search?.summary === "unavailable";
  const highlightsQueued = search?.highlights === "queued";
  const highlightsUnavailable = search?.highlights === "unavailable";
  const [project, interview, highlights, analysisChunks, codebooks, codesForInterview] =
    await Promise.all([
      prisma.project.findUnique({
        where: { id: projectId },
        select: { id: true, name: true }
      }),
      prisma.interview.findUnique({
        where: { id: interviewId },
        include: {
          transcripts: {
            include: { segments: true }
          },
          participants: {
            include: {
              participant: { select: { displayName: true, email: true } }
            }
          }
        }
      }),
      prisma.highlight.findMany({
        where: { interviewId },
        orderBy: { createdAt: "desc" }
      }),
      prisma.analysisChunk.findMany({
        where: { interviewId },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          text: true,
          createdAt: true,
          startCharIndex: true,
          endCharIndex: true,
          assignments: {
            select: {
              confidence: true,
              code: { select: { id: true, label: true } }
            }
          }
        }
      }),
      prisma.codebook.findMany({
        where: { projectId },
        select: { id: true, name: true },
        orderBy: { updatedAt: "desc" }
      }),
      prisma.code.findMany({
        where: { projectId, deprecatedAt: null },
        select: { id: true, label: true, codebookId: true },
        orderBy: [{ sortOrder: "asc" }, { label: "asc" }]
      })
    ]);

  if (!project) {
    return null;
  }

  if (!interview) {
    return (
      <div className="text-sm text-red-400">
        Interview not found. Check the URL or create it via the API.
      </div>
    );
  }

  const transcript = [...interview.transcripts].sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime()
  )[0];
  const transcriptSegments = transcript
    ? [...transcript.segments].sort((a, b) => a.sequenceIndex - b.sequenceIndex).map((s) => ({
        id: s.id,
        sequenceIndex: s.sequenceIndex,
        speakerLabel: s.speakerLabel,
        redactedText: s.redactedText,
        startMs: s.startMs
      }))
    : [];

  const chunksForCodingFilter =
    transcript && transcriptSegments.length > 0
      ? await prisma.analysisChunk.findMany({
          where: { interviewId: interview.id },
          select: {
            transcriptSegmentId: true,
            startCharIndex: true,
            endCharIndex: true,
            assignments: {
              select: { code: { select: { id: true, label: true } } }
            }
          }
        })
      : [];

  const transcriptCodingFilter = buildTranscriptCodeFilterIndex(
    transcriptSegments,
    transcript?.redactedText ?? "",
    chunksForCodingFilter
  );

  const distinctSpeakerCount = new Set(
    transcriptSegments.map((s) => s.speakerLabel?.trim()).filter((x): x is string => Boolean(x))
  ).size;
  const showTranscriptSpeakerLlmAugment =
    transcript != null && distinctSpeakerCount >= 2 && getChatCompletionEnv() != null;

  const participantNames = participantNamesFromInterviewParticipants(
    interview.participants
  );
  const participantLabel =
    participantNames.length === 0
      ? null
      : participantNames.length === 1
        ? participantNames[0]
        : `${participantNames[0]} + ${participantNames.length - 1} more`;
  const interviewDraftLabel = getInterviewDraftLabel(
    interview,
    participantNames,
    interview.status === "completed" || interview.status === "canceled" ? "past" : "default"
  );

  const importHint = (
    <div className="space-y-1 text-xs text-muted-foreground">
      <p>
        Paste the transcript and save — it appears in the main Transcript panel using line-based parsing (prefixes like{" "}
        <span className="font-mono">Name:</span> or <span className="font-mono">I:</span>; anonymous blocks become{" "}
        <span className="font-mono">Participant 1</span>, …). Optional timestamps{" "}
        <span className="font-mono">[mm:ss]</span> / <span className="font-mono">[h:mm:ss]</span> are supported.
      </p>
      <p>
        For Microsoft Word generated transcripts, use the checkbox below: each line looks like{" "}
        <span className="font-mono">00:11:56 Speaker words…</span> (hours:minutes:seconds, then the speaker name without
        a colon). Consecutive lines from the same speaker are merged into one segment; the timecode is stored on each
        merged segment.
      </p>
      <p>
        With two or more detected speakers and LM configured on this app, an optional{" "}
        <span className="font-medium text-foreground/90">Improve speaker labels</span> action appears above the
        transcript after save.
      </p>
    </div>
  );

  const importForm = (
    <div key="import-form" className="space-y-2">
      {importHint}
      <TranscriptImportFlow
        key="import-empty-interview"
        importAction={importTranscript}
        interviewId={interview.id}
        spaceId={spaceId}
        projectId={projectId}
        submitLabel="Import transcript"
      />
    </div>
  );

  const transcriptReplaceForm = transcript ? (
    <details
      key="transcript-replace-panel"
      className="rounded-md border border-border/40 bg-background/40"
    >
      <summary className="cursor-pointer select-none px-3 py-2 text-xs font-medium text-foreground/90 hover:bg-card/60">
        Edit or replace transcript
      </summary>
      <div className="space-y-2 border-t border-border/40 px-3 py-3">
        <p className="text-xs text-amber-600 dark:text-amber-400/90">
          Saving replaces the stored transcript and re-runs speaker parsing. Highlights are kept, but quotes may no longer
          match if the text changed.
        </p>
        {importHint}
        <TranscriptImportFlow
          key={`replace-${transcript.updatedAt.toISOString()}`}
          importAction={importTranscript}
          interviewId={interview.id}
          spaceId={spaceId}
          projectId={projectId}
          submitLabel="Save transcript"
          initialRawText={transcript.redactedText}
          textareaRows={14}
        />
      </div>
    </details>
  ) : null;

  const highlightsForClient = highlights.map((h) => ({
    id: h.id,
    quoteText: h.quoteText,
    createdAt: h.createdAt,
    startCharIndex: h.startCharIndex,
    endCharIndex: h.endCharIndex
  }));

  const chunksForClient = analysisChunks.map(c => ({
    id: c.id,
    text: c.text,
    createdAt: c.createdAt,
    startCharIndex: c.startCharIndex,
    endCharIndex: c.endCharIndex,
    assignments: c.assignments.map(a => ({
      codeId: a.code.id,
      label: a.code.label,
      confidence: a.confidence
    }))
  }));

  const interviewCoding = {
    codebooks: codebooks.map(b => ({ id: b.id, name: b.name })),
    codes: codesForInterview.map(co => ({
      id: co.id,
      label: co.label,
      codebookId: co.codebookId
    })),
    defaultCodebookId: codebooks[0]?.id ?? null
  };

  return (
    <div className="flex flex-1 flex-col gap-6">
      <InterviewDetailShell
        interviewId={interview.id}
        spaceId={spaceId}
        projectId={projectId}
        initialTitle={interview.title}
        draftDisplayLabel={interviewDraftLabel}
        initialSummaryText={interview.summaryText}
        interviewUpdatedAt={interview.updatedAt.toISOString()}
        participantDisplayName={participantLabel}
        status={interview.status}
        transcriptText={transcript?.redactedText ?? null}
        transcriptSegments={transcriptSegments}
        highlights={highlightsForClient}
        addHighlight={addHighlight}
        deleteHighlight={deleteHighlight}
        analysisChunks={chunksForClient}
        interviewCoding={interviewCoding}
        deleteAnalysisChunk={deleteAnalysisChunk}
        applyTranscriptSpeakerLlmAugment={applyTranscriptSpeakerLlmAugment}
        showTranscriptSpeakerLlmAugment={showTranscriptSpeakerLlmAugment}
        importForm={importForm}
        transcriptReplaceForm={transcriptReplaceForm}
        summaryQueued={summaryQueued}
        summaryUnavailable={summaryUnavailable}
        analyzeQueued={analyzeQueued}
        analyzeUnavailable={analyzeUnavailable}
        highlightsQueued={highlightsQueued}
        highlightsUnavailable={highlightsUnavailable}
        transcriptCodingFilter={transcriptCodingFilter}
        renameInterview={renameInterview}
        renameTranscriptSpeaker={renameTranscriptSpeaker}
        updateInterviewSummary={updateInterviewSummary}
      />
    </div>
  );
}
