import { prisma } from "@web/lib/prisma";
import Link from "next/link";
import { createInterview } from "./interview-actions";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

export default async function NewInterviewPage({ params, searchParams }: PageParams) {
  const { spaceId, projectId } = await params;
  const search = await searchParams;
  const initialParticipantId =
    typeof search?.participantId === "string" ? search.participantId : undefined;

  const [project, participants] = await Promise.all([
    prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true, name: true }
    }),
    prisma.participant.findMany({
      where: { projectId },
      orderBy: { displayName: "asc" },
      select: { id: true, displayName: true, email: true }
    })
  ]);

  if (!project) {
    return (
      <div className="text-sm text-red-400">
        Project not found.
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          New interview
        </h1>
        <p className="text-sm text-muted-foreground">
          Schedule an interview for {project.name}. You can add a transcript and
          highlights on the next page.
        </p>
      </header>

      <form
        action={createInterview}
        className="flex max-w-md flex-col gap-4 rounded-md border border-border/40 bg-card/40 p-4"
      >
        <input type="hidden" name="projectId" value={projectId} />
        <input type="hidden" name="spaceId" value={spaceId} />

        <label className="block space-y-1 text-sm">
          <span className="text-foreground">Participants (optional)</span>
          <div className="max-h-32 space-y-1 overflow-y-auto rounded border border-border/40 bg-card/60 p-2">
            {participants.map(p => (
              <label
                key={p.id}
                className="flex items-center gap-2 rounded px-1 py-0.5 text-xs hover:bg-muted/60"
              >
                <input
                  type="checkbox"
                  name="participantIds"
                  value={p.id}
                  defaultChecked={initialParticipantId === p.id}
                  className="h-3 w-3 rounded border-border/55 bg-background text-foreground"
                />
                <span className="flex-1 truncate text-foreground">
                  {p.displayName || p.email || p.id.slice(0, 8)}
                </span>
              </label>
            ))}
            {participants.length === 0 && (
              <div className="text-[11px] text-muted-foreground">
                No participants yet. You can create them on the Participants page.
              </div>
            )}
          </div>
        </label>

        <label className="block space-y-1 text-sm">
          <span className="text-foreground">Status</span>
          <select
            name="status"
            className="w-full rounded border border-border/40 bg-card px-2 py-1.5 text-xs text-foreground outline-none focus:border-border/60"
          >
            <option value="pending">Pending</option>
            <option value="scheduled">Scheduled</option>
            <option value="completed">Completed</option>
            <option value="canceled">Canceled</option>
          </select>
        </label>

        <label className="block space-y-1 text-sm">
          <span className="text-foreground">Scheduled at (optional)</span>
          <input
            type="datetime-local"
            name="scheduledAt"
            className="w-full rounded border border-border/40 bg-card px-2 py-1.5 text-xs text-foreground outline-none focus:border-border/60"
          />
        </label>

        <div className="flex items-center gap-3 pt-2">
          <button
            type="submit"
            className="rounded bg-muted px-3 py-1.5 text-xs font-medium text-foreground hover:bg-card"
          >
            Create interview
          </button>
          <Link
            href={`/spaces/${spaceId}/projects/${projectId}/interviews`}
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
