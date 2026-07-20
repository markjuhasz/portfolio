import { prisma } from "@web/lib/prisma";
import Link from "next/link";
import { splitReadmeForCondensedView } from "@web/lib/readme-split";
import {
  acceptReadmeSuggestion,
  rejectReadmeSuggestion,
  createSampleReadmeSuggestion
} from "./readme-actions";
import { ReadmeAiSuggestionPoller } from "./readme-ai-suggestion-poller";
import { ReadmeCondensedLayout } from "./readme-condensed-layout";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
  searchParams?: Promise<{ readmeRefresh?: string; readmeBootstrap?: string }>;
};

export default async function ProjectReadmeEditPage({
  params,
  searchParams
}: PageParams) {
  const { spaceId, projectId } = await params;
  const sp = (await searchParams) ?? {};
  const refreshNotice = sp.readmeRefresh;
  const bootstrapNotice = sp.readmeBootstrap;

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: {
      readme: {
        include: {
          currentRevision: true,
          revisions: {
            orderBy: { createdAt: "desc" },
            take: 5
          },
          suggestions: {
            orderBy: { createdAt: "desc" },
            take: 20
          }
        }
      }
    }
  });

  if (!project) {
    return (
      <div className="text-sm text-red-400">
        Project not found. Check the URL or create the project via the API.
      </div>
    );
  }

  const revision = project.readme?.currentRevision;
  const initialContent = revision?.contentMarkdown ?? "";
  const readmeSplit = splitReadmeForCondensedView(initialContent);

  const aiSuggestionBaselineMs =
    project.readme?.suggestions
      ?.filter(s => s.source === "ai")
      .reduce((m, s) => Math.max(m, s.createdAt.getTime()), 0) ?? 0;

  const readmeQueuedPoll =
    refreshNotice === "queued" || bootstrapNotice === "queued";

  return (
    <div className="flex flex-1 flex-col gap-6">
      <ReadmeAiSuggestionPoller
        projectId={project.id}
        baselineAiSuggestionMs={aiSuggestionBaselineMs}
        active={readmeQueuedPoll}
        clearParam={bootstrapNotice === "queued" ? "readmeBootstrap" : "readmeRefresh"}
      />
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Edit README – {project.name}
        </h1>
        <p className="text-sm text-muted-foreground">
          Scannable overview for stakeholders; the editor below holds the full markdown
          revision.
        </p>
        {refreshNotice === "queued" && (
          <p className="rounded border border-emerald-800/80 bg-emerald-950/40 px-3 py-2 text-xs text-tertiary">
            README refresh queued. This page reloads when a new AI suggestion is ready.
          </p>
        )}
        {refreshNotice === "error" && (
          <p className="rounded border border-red-800/80 bg-red-950/40 px-3 py-2 text-xs text-red-200">
            Could not queue README refresh. Is Redis running and is the worker
            process up?
          </p>
        )}
        {bootstrapNotice === "queued" && (
          <p className="rounded border border-emerald-800/80 bg-emerald-950/40 px-3 py-2 text-xs text-tertiary">
            Initial README generation queued. This page reloads when a new AI suggestion is ready.
          </p>
        )}
        {bootstrapNotice === "error" && (
          <p className="rounded border border-red-800/80 bg-red-950/40 px-3 py-2 text-xs text-red-200">
            Could not queue initial README. Is Redis running and is the worker
            process up?
          </p>
        )}
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <form
              action={`/api/v1/projects/${project.id}/readme/refresh-queue`}
              method="post"
              className="inline"
            >
              <input type="hidden" name="spaceId" value={spaceId} />
              <button
                type="submit"
                className="rounded-md border border-border/35 bg-muted/35 px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/45"
              >
                Refresh README from project (AI)
              </button>
            </form>
            <span className="text-[11px] text-muted-foreground max-w-xl">
              Updates from Postgres-backed project data plus your current README. When{" "}
              <span className="font-mono">OPENVIKING_ENABLED</span> is on the worker,
              refresh may add bounded semantic excerpts from the project&apos;s OpenViking
              memory and evidence graph (never replacing database facts). Uses OpenAI-compatible
              chat (<strong>JSON mode</strong> when supported) with retry and markdown fallback.
              Requires worker + Redis + <span className="font-mono">LM_SERVER_BASE_URL</span>.
              Result is a suggestion unless <span className="font-mono">README_AI_AUTO_APPLY</span>{" "}
              is set on the worker.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <form
              action={`/api/v1/projects/${project.id}/readme/refresh-queue`}
              method="post"
              className="inline"
            >
              <input type="hidden" name="spaceId" value={spaceId} />
              <input type="hidden" name="mode" value="bootstrap" />
              <button
                type="submit"
                className="rounded-md border border-border/35 bg-muted/35 px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/45"
              >
                Generate initial README (AI)
              </button>
            </form>
            <span className="text-[11px] text-muted-foreground max-w-xl">
              PM-style first draft (goals, participants, evidence snapshot) when
              the README is empty or you want a clean overview. Same queue and
              suggestion flow as refresh. Prompt style is inspired by product /
              feedback-synthesizer conventions, not bundled third-party agent
              files.
            </span>
          </div>
        </div>
      </header>

      <section className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">Overview preview</h2>
          <span className="text-[11px] text-muted-foreground">
            Condensed from the current revision (sections before{" "}
            <span className="font-mono">## Notes</span>, or the first blocks).
          </span>
        </div>
        <ReadmeCondensedLayout
          condensedMarkdown={readmeSplit.condensed}
          restMarkdown={readmeSplit.rest}
          spaceId={spaceId}
          projectId={project.id}
        />
      </section>

      <div className="grid gap-6 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <form
          action={`/api/v1/projects/${project.id}/readme/revisions`}
          method="post"
          className="space-y-3"
        >
          <input type="hidden" name="source" value="human" />
          <input type="hidden" name="spaceId" value={spaceId} />
          <label className="block space-y-1 text-sm">
            <span className="text-foreground">Title</span>
            <input
              name="title"
              defaultValue={revision?.title ?? project.name}
              className="w-full rounded border border-border/40 bg-card px-2 py-1 text-xs text-foreground outline-none focus:border-border/60"
            />
          </label>

          <label className="block space-y-1 text-sm">
            <span className="text-foreground">Content (Markdown)</span>
            <textarea
              name="contentMarkdown"
              defaultValue={initialContent}
              rows={18}
              className="w-full rounded border border-border/40 bg-card px-2 py-2 text-xs text-foreground outline-none focus:border-border/60"
            />
          </label>

          <label className="block space-y-1 text-sm">
            <span className="text-foreground">Change summary (optional)</span>
            <input
              name="changeSummary"
              placeholder="What changed in this revision?"
              className="w-full rounded border border-border/40 bg-card px-2 py-1 text-xs text-foreground outline-none focus:border-border/60"
            />
          </label>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              className="rounded bg-muted px-3 py-1 text-xs font-medium text-foreground hover:bg-card"
            >
              Save new revision
            </button>
            <Link
              href={`/spaces/${spaceId}/projects/${project.id}`}
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              Cancel
            </Link>
          </div>
        </form>

        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-foreground">
            Suggestions
          </h2>
          <div className="rounded-md border border-border/40 bg-card/40 text-xs text-foreground/90">
            {project.readme?.suggestions
              ?.filter(s => s.status === "pending")
              .map(s => (
                <div
                  key={s.id}
                  className="border-b border-border/40 px-3 py-2 last:border-b-0"
                >
                  <div className="font-medium text-foreground">
                    {s.changeSummary || "Suggested update"}
                  </div>
                  {s.fromEntityType && (
                    <div className="mt-0.5 text-muted-foreground">
                      From: {s.fromEntityType}
                      {s.fromEntityId ? ` (${s.fromEntityId.slice(0, 8)}…)` : ""}
                    </div>
                  )}
                  <div className="mt-2 flex flex-wrap gap-2">
                    <form action={acceptReadmeSuggestion} className="inline">
                      <input type="hidden" name="projectId" value={project.id} />
                      <input type="hidden" name="suggestionId" value={s.id} />
                      <input type="hidden" name="spaceId" value={spaceId} />
                      <button
                        type="submit"
                        className="rounded bg-emerald-600/80 px-2 py-1 text-foreground hover:bg-emerald-600"
                      >
                        Accept
                      </button>
                    </form>
                    <form action={rejectReadmeSuggestion} className="inline">
                      <input type="hidden" name="projectId" value={project.id} />
                      <input type="hidden" name="suggestionId" value={s.id} />
                      <input type="hidden" name="spaceId" value={spaceId} />
                      <button
                        type="submit"
                        className="rounded bg-muted px-2 py-1 text-foreground/90 hover:bg-muted"
                      >
                        Reject
                      </button>
                    </form>
                  </div>
                </div>
              ))}
            {(!project.readme ||
              project.readme.suggestions.filter(s => s.status === "pending")
                .length === 0) && (
              <div className="px-3 py-4 text-muted-foreground">
                No pending suggestions. Create one via the API or use the sample
                below.
              </div>
            )}
            <div className="border-t border-border/40 px-3 py-2">
              <form action={createSampleReadmeSuggestion} className="inline">
                <input type="hidden" name="projectId" value={project.id} />
                <input type="hidden" name="spaceId" value={spaceId} />
                <button
                  type="submit"
                  className="text-xs text-muted-foreground hover:text-foreground"
                >
                  + Add sample suggestion
                </button>
              </form>
            </div>
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-foreground">
            Recent revisions
          </h2>
          <div className="rounded-md border border-border/40 bg-card/40 text-xs text-foreground/90">
            {project.readme?.revisions.map(r => (
              <div
                key={r.id}
                className="border-b border-border/40 px-3 py-2 last:border-b-0"
              >
                <div className="font-medium text-foreground">
                  v{r.versionNumber} &middot;{" "}
                  {r.createdAt.toISOString().slice(0, 10)}
                </div>
                {r.changeSummary && (
                  <div className="mt-1 text-foreground/90">
                    {r.changeSummary}
                  </div>
                )}
              </div>
            ))}
            {(!project.readme || project.readme.revisions.length === 0) && (
              <div className="px-3 py-4 text-xs text-muted-foreground">
                No revisions yet – saving will create the first README version
                using the default template.
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

