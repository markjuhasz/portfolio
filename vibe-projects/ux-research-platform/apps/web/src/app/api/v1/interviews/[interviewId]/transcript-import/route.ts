import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";
import { parseTranscriptForImport } from "@web/lib/transcript-import-pipeline";
import { removeTranscriptsForInterview } from "@web/lib/transcript-replace";
import { recordProjectActivity } from "@db/project-activity";
import { queueOpenVikingMemorySync } from "@web/lib/openviking-memory-queue";

type RouteParams = {
  params: Promise<{ interviewId: string }>;
};

export async function POST(request: Request, { params }: RouteParams) {
  const { interviewId } = await params;
  const body = await request.json().catch(() => ({}));

  const {
    rawText,
    redactedText,
    wordTimestampTranscript
  }: {
    rawText: string;
    redactedText?: string;
    /** When true, parse `HH:MM:SS Speaker …` (Word-style) and merge consecutive same speaker. */
    wordTimestampTranscript?: boolean;
  } = body;

  if (!rawText) {
    return NextResponse.json({ error: "rawText is required" }, { status: 400 });
  }

  const interview = await prisma.interview.findUnique({
    where: { id: interviewId }
  });

  if (!interview) {
    return NextResponse.json({ error: "Interview not found" }, { status: 404 });
  }

  const source = (redactedText ?? rawText).trim();
  const wordMode = wordTimestampTranscript === true;

  await removeTranscriptsForInterview(interview.id);

  const { segments, redactedText: canonical } = parseTranscriptForImport(source, {
    wordTimestampTranscript: wordMode
  });

  const transcript = await prisma.transcript.create({
    data: {
      interviewId: interview.id,
      rawText,
      redactedText: canonical,
      segments: {
        create: segments.map((s, sequenceIndex) => ({
          sequenceIndex,
          speakerLabel: s.speakerLabel,
          startMs: s.startMs,
          rawText: s.body,
          redactedText: s.body
        }))
      }
    }
  });

  try {
    await recordProjectActivity(prisma, {
      projectId: interview.projectId,
      kind: "transcript_imported",
      entityType: "interview",
      entityId: interview.id,
      summary: wordMode
        ? "Transcript imported (Word timecode format)"
        : "Transcript imported with speaker segments"
    });
  } catch (e) {
    console.warn("[project-activity] transcript_imported failed:", e);
  }
  void queueOpenVikingMemorySync(interview.projectId).catch(err =>
    console.warn("[openviking-memory] queue failed:", err)
  );

  return NextResponse.json(transcript, { status: 201 });
}
