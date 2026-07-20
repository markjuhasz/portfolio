type Props = {
  importAction: (formData: FormData) => Promise<void>;
  interviewId: string;
  spaceId: string;
  projectId: string;
  submitLabel: string;
  initialRawText?: string;
  textareaRows?: number;
};

export function TranscriptImportFlow({
  importAction,
  interviewId,
  spaceId,
  projectId,
  submitLabel,
  initialRawText = "",
  textareaRows = 12
}: Props) {
  return (
    <form action={importAction} className="space-y-3">
      <input type="hidden" name="interviewId" value={interviewId} />
      <input type="hidden" name="spaceId" value={spaceId} />
      <input type="hidden" name="projectId" value={projectId} />
      <textarea
        name="rawText"
        required
        rows={textareaRows}
        defaultValue={initialRawText}
        placeholder={'e.g. I: How did that feel?\nL: Pretty good overall…'}
        className="w-full rounded-md bg-muted/35 px-2 py-2 font-mono text-xs text-foreground outline-none ring-primary/15 focus-visible:ring-2"
      />
      <label className="flex cursor-pointer items-start gap-2.5 text-xs text-foreground/90">
        <input
          type="checkbox"
          name="wordTimestampTranscript"
          value="on"
          className="mt-0.5 h-3.5 w-3.5 shrink-0 rounded border-border/60 bg-background accent-primary"
        />
        <span>
          <span className="font-medium">Word timecode transcript</span>
          <span className="block text-[11px] text-muted-foreground">
            Each line starts with <span className="font-mono">h:mm:ss</span> (two digits per unit), then the speaker
            name and text — no colon after the name. Consecutive lines from the same speaker are merged; the first
            timecode is kept on the segment.
          </span>
        </span>
      </label>
      <button
        type="submit"
        className="rounded-md bg-muted px-3 py-1.5 text-xs font-medium text-foreground hover:bg-card/80"
      >
        {submitLabel}
      </button>
    </form>
  );
}
