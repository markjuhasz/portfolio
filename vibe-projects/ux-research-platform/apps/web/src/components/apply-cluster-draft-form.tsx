"use client";

type DraftThemeRow = {
  id: string;
  name: string;
  description: string;
  observationIds: string[];
  confidence?: number;
};

type Props = {
  projectId: string;
  spaceId: string;
  synthesisJobId: string;
  workflowOutputNodeId: string;
  draftThemes: DraftThemeRow[];
  observationCount: number;
  errorMessage?: string;
};

export function ApplyClusterDraftForm({
  projectId,
  spaceId,
  synthesisJobId,
  workflowOutputNodeId,
  draftThemes,
  observationCount,
  errorMessage
}: Props) {
  if (errorMessage) {
    return (
      <div className="rounded border border-amber-900/50 bg-amber-950/30 px-3 py-2 text-[11px] text-amber-700/90 dark:text-amber-600 dark:text-amber-400/90">
        {errorMessage}
      </div>
    );
  }

  if (draftThemes.length === 0) {
    return (
      <div className="rounded border border-border/40 bg-background/50 px-3 py-2 text-[11px] text-muted-foreground">
        No draft themes in this output. Check cluster node configuration and observation
        count.
      </div>
    );
  }

  const themeCount = draftThemes.length;
  const summary = `${observationCount} obs → ${themeCount} theme${themeCount === 1 ? "" : "s"} (review)`;

  return (
    <form
      action={`/api/v1/projects/${projectId}/synthesis/apply-cluster-draft`}
      method="post"
      className="space-y-2 rounded border border-border/50 bg-background/40 p-3"
    >
      <input type="hidden" name="spaceId" value={spaceId} />
      <input type="hidden" name="synthesisJobId" value={synthesisJobId} />
      <input type="hidden" name="workflowOutputNodeId" value={workflowOutputNodeId} />
      <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        Apply draft themes
      </h3>
      <p className="text-[11px] text-foreground/90">{summary}</p>
      <ul className="max-h-40 space-y-1 overflow-y-auto text-[11px] text-muted-foreground">
        {draftThemes.map(dt => (
          <li key={dt.id} className="border-b border-border/30 pb-1">
            <span className="font-medium text-foreground">{dt.name}</span>
            <span className="text-muted-foreground">
              {" "}
              · {dt.observationIds.length} observation
              {dt.observationIds.length === 1 ? "" : "s"}
            </span>
          </li>
        ))}
      </ul>
      <p className="text-[10px] text-muted-foreground">
        Creates taxonomy themes and replaces observation tags for the listed observations.
      </p>
      <button
        type="submit"
        className="rounded bg-emerald-600 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-emerald-500"
      >
        Apply to theme catalog
      </button>
    </form>
  );
}
