import Link from "next/link";
import { prisma } from "@web/lib/prisma";
import { DeleteAllButton } from "@web/components/delete-all-button";

export const dynamic = "force-dynamic";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

function confidenceBand(c: number | null | undefined): string {
  if (c == null) return "⚪";
  const pct = Math.round(c * 100);
  if (pct >= 75) return "🟢";
  if (pct >= 50) return "🟡";
  return "🔴";
}

export default async function ThemesPage({ params }: PageParams) {
  const { spaceId, projectId } = await params;

  const [project, themes] = await Promise.all([
    prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true, name: true }
    }),
    prisma.theme.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        status: true,
        observationCount: true,
        confidence: true
      }
    })
  ]);

  if (!project) {
    return null;
  }

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              Codebook tags
            </h1>
            <p className="text-sm text-muted-foreground">
              Project-wide labels for observations (aligned with codebook codes). Tags appear here
              when you save observations or apply synthesis; you can also add names manually below.
              Synthesis can target them via{" "}
              <span className="font-mono text-foreground/90">themeIds</span>.
            </p>
          </div>
          {themes.length > 0 && (
            <DeleteAllButton
              action={`/api/v1/projects/${projectId}/themes/delete-all`}
              label="Delete all tags"
              confirmMessage="Delete all codebook tags for this project? This cannot be undone."
              successMessage="All tags for this project have been deleted."
            />
          )}
        </div>
      </header>

      <section className="rounded-md border border-border/40 bg-card/40 p-3">
        <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          Add tag
        </h2>
        <form
          action={`/api/v1/projects/${projectId}/themes`}
          method="post"
          className="flex flex-wrap items-end gap-2"
        >
          <input type="hidden" name="spaceId" value={spaceId} />
          <label className="flex min-w-[200px] flex-1 flex-col gap-1 text-[11px] text-muted-foreground">
            Name
            <input
              name="name"
              type="text"
              required
              maxLength={200}
              placeholder="e.g. Trust and credibility"
              className="rounded border border-border/50 bg-background px-2 py-1.5 text-xs text-foreground placeholder:text-muted-foreground"
            />
          </label>
          <button
            type="submit"
            className="rounded bg-muted px-3 py-1.5 text-xs font-medium text-foreground hover:bg-card"
          >
            Create
          </button>
        </form>
      </section>

      <section className="space-y-3">
        <div className="rounded-md border border-border/40 bg-card/40">
          {themes.map(theme => (
            <Link
              key={theme.id}
              href={`/spaces/${spaceId}/projects/${projectId}/themes/${theme.id}`}
              className="block border-b border-border/40 px-3 py-2 text-xs last:border-b-0 hover:bg-muted/60"
            >
              <div className="font-medium text-foreground">
                {theme.name}{" "}
                <span className="ml-1 text-[11px] text-muted-foreground">
                  {confidenceBand(theme.confidence)}{" "}
                  {theme.confidence != null
                    ? `${Math.round(theme.confidence * 100)}%`
                    : "—"}{" "}
                  ({theme.observationCount} obs) · {theme.status}
                </span>
              </div>
            </Link>
          ))}
          {themes.length === 0 && (
            <div className="px-3 py-4 text-xs text-muted-foreground">
              No tags yet. Use the form above, or save observations whose evidence uses coded
              chunks so labels sync from the codebook.
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
