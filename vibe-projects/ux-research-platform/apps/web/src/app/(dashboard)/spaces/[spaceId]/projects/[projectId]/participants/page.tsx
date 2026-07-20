import Link from "next/link";
import { prisma } from "@web/lib/prisma";
import { createParticipant } from "./participants-actions";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

export default async function ParticipantsPage({ params }: PageParams) {
  const { spaceId, projectId } = await params;

  const [project, participants] = await Promise.all([
    prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true, name: true }
    }),
    prisma.participant.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" }
    })
  ]);

  if (!project) {
    return null;
  }

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Participants
        </h1>
        <p className="text-sm text-muted-foreground">
          Lightweight participant directory for this project.
        </p>
      </header>

      <form
        action={createParticipant}
        className="flex max-w-md flex-col gap-3 rounded-md border border-border/40 bg-card/40 p-4 text-xs"
      >
        <input type="hidden" name="projectId" value={projectId} />
        <input type="hidden" name="spaceId" value={spaceId} />

        <label className="block space-y-1 text-sm">
          <span className="text-foreground">Name</span>
          <input
            type="text"
            name="displayName"
            placeholder="e.g. Alex Doe"
            className="w-full rounded border border-border/40 bg-card px-2 py-1.5 text-xs text-foreground outline-none focus:border-border/60"
          />
        </label>

        <label className="block space-y-1 text-sm">
          <span className="text-foreground">Email (optional)</span>
          <input
            type="email"
            name="email"
            placeholder="alex@example.com"
            className="w-full rounded border border-border/40 bg-card px-2 py-1.5 text-xs text-foreground outline-none focus:border-border/60"
          />
        </label>

        <div className="pt-1">
          <button
            type="submit"
            className="rounded bg-muted px-3 py-1.5 text-xs font-medium text-foreground hover:bg-card"
          >
            Add participant
          </button>
        </div>
      </form>

      <div className="rounded-md border border-border/40 bg-card/40 text-xs">
        <div className="grid grid-cols-[2fr_2fr_2fr] border-b border-border/40 px-3 py-2 font-medium text-foreground">
          <span>Name</span>
          <span>Email</span>
          <span>Created</span>
        </div>
        {participants.map(p => (
          <Link
            key={p.id}
            href={`/spaces/${spaceId}/projects/${projectId}/participants/${p.id}`}
            className="grid grid-cols-[2fr_2fr_2fr] border-b border-border/40 px-3 py-2 text-foreground/90 last:border-b-0 hover:bg-muted/60"
          >
            <span className="font-medium text-foreground">
              {p.displayName ?? "Untitled"}
            </span>
            <span>{p.email ?? "—"}</span>
            <span>{p.createdAt.toISOString().slice(0, 10)}</span>
          </Link>
        ))}
        {participants.length === 0 && (
          <div className="px-3 py-4 text-xs text-muted-foreground">
            No participants yet. Use the form above to add the first participant.
          </div>
        )}
      </div>
    </div>
  );
}

