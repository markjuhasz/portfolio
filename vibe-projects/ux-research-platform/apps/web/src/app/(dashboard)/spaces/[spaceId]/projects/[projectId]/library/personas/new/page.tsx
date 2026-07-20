import Link from "next/link";
import { notFound } from "next/navigation";

import { getProjectArtefactMeta } from "@web/lib/project-artefact-queries";
import { createPersona } from "../persona-actions";

export const dynamic = "force-dynamic";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

const inputClass =
  "w-full rounded border border-border/40 bg-card px-2 py-1.5 text-xs text-foreground outline-none focus:border-border/60";

export default async function NewPersonaPage({ params }: PageParams) {
  const { spaceId, projectId } = await params;

  const project = await getProjectArtefactMeta(projectId);
  if (!project) notFound();

  const listHref = `/spaces/${spaceId}/projects/${projectId}/library/personas`;

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          New persona
        </h1>
        <p className="text-sm text-muted-foreground">
          Create a research-backed archetype for this project. Goals, pain points, and quote hints
          accept one item per line.
        </p>
      </header>

      <form action={createPersona} className="flex max-w-lg flex-col gap-3 text-xs">
        <input type="hidden" name="projectId" value={projectId} />
        <input type="hidden" name="spaceId" value={spaceId} />

        <label className="block space-y-1 text-sm">
          <span className="text-foreground">Name</span>
          <input
            type="text"
            name="name"
            required
            placeholder="e.g. Busy parent booking travel"
            className={inputClass}
          />
        </label>

        <label className="block space-y-1 text-sm">
          <span className="text-foreground">Demographics / snapshot</span>
          <textarea
            name="demographics"
            rows={3}
            placeholder="Role, context, relevant background—only what informs design decisions"
            className={inputClass}
          />
        </label>

        <label className="block space-y-1 text-sm">
          <span className="text-foreground">Behaviors</span>
          <textarea
            name="behaviors"
            rows={3}
            placeholder="How they typically act when using the product or service"
            className={inputClass}
          />
        </label>

        <label className="block space-y-1 text-sm">
          <span className="text-foreground">Goals (one per line)</span>
          <textarea name="goalsText" rows={4} className={inputClass} />
        </label>

        <label className="block space-y-1 text-sm">
          <span className="text-foreground">Pain points (one per line)</span>
          <textarea name="painPointsText" rows={4} className={inputClass} />
        </label>

        <label className="block space-y-1 text-sm">
          <span className="text-foreground">Quote hints (one per line)</span>
          <textarea
            name="quoteHintsText"
            rows={3}
            placeholder="Short attitude lines you can later tie to real quotes"
            className={inputClass}
          />
        </label>

        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="submit"
            className="rounded bg-primary-gradient px-3 py-1.5 text-xs font-medium text-primary-gradient-foreground"
          >
            Create persona
          </button>
          <Link
            href={listHref}
            className="rounded border border-border/40 px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted/60"
          >
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
