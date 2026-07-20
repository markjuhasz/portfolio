"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@web/components/ui/button";

type Props = {
  applyTranscriptSpeakerLlmAugment: (formData: FormData) => Promise<void>;
  interviewId: string;
  spaceId: string;
  projectId: string;
  /** Baseline parsing is on-screen; LM refines speaker labels only when true. */
  visible: boolean;
};

export function TranscriptSpeakerLlmBanner({
  applyTranscriptSpeakerLlmAugment,
  interviewId,
  spaceId,
  projectId,
  visible
}: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  if (!visible) return null;

  return (
    <div className="rounded-lg bg-muted/40 px-3 py-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1 text-xs text-muted-foreground">
          <p className="font-medium text-foreground/90">Optional speaker-label pass</p>
          <p>
            The transcript below reflects line-based parsing. If you want short labels refined into clearer roles (e.g.
            Interviewer / Participant), run a quick model pass — needs{" "}
            <span className="font-mono text-foreground/85">LM_SERVER_BASE_URL</span> on this app (optional{" "}
            <span className="font-mono">TRANSCRIPT_SPEAKER_MODEL</span>).
          </p>
        </div>
        <form
          className="shrink-0"
          action={(formData) => {
            startTransition(() => {
              void applyTranscriptSpeakerLlmAugment(formData).then(() => {
                router.refresh();
              });
            });
          }}
        >
          <input type="hidden" name="interviewId" value={interviewId} />
          <input type="hidden" name="spaceId" value={spaceId} />
          <input type="hidden" name="projectId" value={projectId} />
          <Button type="submit" variant="outline" size="sm" disabled={pending} className="whitespace-nowrap">
            {pending ? "…" : "Improve speaker labels"}
          </Button>
        </form>
      </div>
    </div>
  );
}
