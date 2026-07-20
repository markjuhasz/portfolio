import Link from "next/link";
import { notFound } from "next/navigation";
import {
  getInterviewDraftLabel,
  participantNamesFromInterviewParticipants
} from "@web/lib/interview-draft-label";
import { prisma } from "@web/lib/prisma";
import { updateParticipant } from "../participants-actions";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string; participantId: string }>;
};

export default async function ParticipantDetailPage({ params }: PageParams) {
  const { spaceId, projectId, participantId } = await params;

  const [project, participant, personas] = await Promise.all([
    prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true, name: true }
    }),
    prisma.participant.findFirst({
      where: {
        id: participantId,
        projectId
      },
      include: {
        persona: { select: { id: true, name: true } }
      }
    }),
    prisma.persona.findMany({
      where: { projectId },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: { id: true, name: true }
    })
  ]);

  if (!project) return null;
  if (!participant) notFound();

  const interviews = await prisma.interview.findMany({
    where: {
      projectId,
      participants: {
        some: {
          participantId
        }
      }
    },
    orderBy: [{ scheduledAt: "asc" }, { createdAt: "desc" }],
    include: {
      participants: {
        include: {
          participant: { select: { displayName: true, email: true } }
        }
      }
    }
  });

  const upcoming = interviews.filter(
    i => i.status === "scheduled" || i.status === "pending"
  );
  const past = interviews.filter(
    i => i.status === "completed" || i.status === "canceled"
  );

  const displayName = participant.displayName ?? participant.email ?? "Unnamed participant";

  const inputClass =
    "w-full rounded border border-border/40 bg-card px-2 py-1.5 text-xs text-foreground outline-none focus:border-border/60";

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          {displayName}
        </h1>
        <p className="text-sm text-muted-foreground">
          Added {participant.createdAt.toISOString().slice(0, 10)}.
          {" · "}
          {interviews.length} interview{interviews.length !== 1 ? "s" : ""} in this project.
        </p>
        <Link
          href={`/spaces/${spaceId}/projects/${projectId}/interviews/new?participantId=${participant.id}`}
          className="inline-block rounded bg-muted px-3 py-1.5 text-xs font-medium text-foreground hover:bg-card"
        >
          New interview
        </Link>
      </header>

      <section className="space-y-3 rounded-md border border-border/40 bg-card/40 p-4 text-xs">
        <h2 className="text-sm font-semibold text-foreground">Profile</h2>
        <p className="text-[11px] text-muted-foreground">
          Optional fields help recruiting and synthesis. Keep internal notes free of unnecessary
          personal identifiers.
        </p>
        <form action={updateParticipant} className="flex max-w-lg flex-col gap-3">
          <input type="hidden" name="projectId" value={projectId} />
          <input type="hidden" name="spaceId" value={spaceId} />
          <input type="hidden" name="participantId" value={participant.id} />

          <label className="block space-y-1 text-sm">
            <span className="text-foreground">Name</span>
            <input
              type="text"
              name="displayName"
              defaultValue={participant.displayName ?? ""}
              className={inputClass}
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="text-foreground">Email</span>
            <input
              type="email"
              name="email"
              defaultValue={participant.email ?? ""}
              className={inputClass}
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="text-foreground">Role</span>
            <input
              type="text"
              name="roleTitle"
              defaultValue={participant.roleTitle ?? ""}
              placeholder="e.g. Staff nurse"
              className={inputClass}
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="text-foreground">Department</span>
            <input
              type="text"
              name="department"
              defaultValue={participant.department ?? ""}
              className={inputClass}
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="text-foreground">Location</span>
            <input
              type="text"
              name="location"
              defaultValue={participant.location ?? ""}
              placeholder="City, region, or remote"
              className={inputClass}
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="text-foreground">Product experience</span>
            <input
              type="text"
              name="productExperience"
              defaultValue={participant.productExperience ?? ""}
              placeholder="e.g. First-time user, power user"
              className={inputClass}
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="text-foreground">Usage context</span>
            <textarea
              name="usageContext"
              rows={2}
              defaultValue={participant.usageContext ?? ""}
              placeholder="How they use the product, constraints, devices…"
              className={inputClass}
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="text-foreground">Internal notes</span>
            <textarea
              name="internalNotes"
              rows={2}
              defaultValue={participant.internalNotes ?? ""}
              placeholder="Researcher-only; avoid unnecessary PII"
              className={inputClass}
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="text-foreground">Connected persona</span>
            <select
              name="personaId"
              defaultValue={participant.personaId ?? "__none__"}
              className={inputClass}
            >
              <option value="__none__">None</option>
              {personas.map(p => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <div className="pt-1">
            <button
              type="submit"
              className="rounded bg-muted px-3 py-1.5 text-xs font-medium text-foreground hover:bg-card"
            >
              Save profile
            </button>
          </div>
        </form>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-foreground">Upcoming meetings</h2>
        <div className="rounded-md border border-border/40 bg-card/40 text-xs">
          {upcoming.map(i => (
            <Link
              key={i.id}
              href={`/spaces/${spaceId}/projects/${projectId}/interviews/${i.id}`}
              className="block border-b border-border/40 px-3 py-2 last:border-b-0 hover:bg-muted/60"
            >
              <span className="font-medium text-foreground">
                {getInterviewDraftLabel(
                  i,
                  participantNamesFromInterviewParticipants(i.participants),
                  "default"
                )}
              </span>
              <span className="ml-2 text-foreground/90">
                {(i.scheduledAt ?? i.createdAt).toISOString().slice(0, 16)}
              </span>
            </Link>
          ))}
          {upcoming.length === 0 && (
            <div className="px-3 py-4 text-xs text-muted-foreground">
              No upcoming meetings with this participant.
            </div>
          )}
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-foreground">Past meetings</h2>
        <div className="rounded-md border border-border/40 bg-card/40 text-xs">
          {past.map(i => (
            <Link
              key={i.id}
              href={`/spaces/${spaceId}/projects/${projectId}/interviews/${i.id}`}
              className="block border-b border-border/40 px-3 py-2 last:border-b-0 hover:bg-muted/60"
            >
              <span className="font-medium text-foreground">
                {getInterviewDraftLabel(
                  i,
                  participantNamesFromInterviewParticipants(i.participants),
                  "past"
                )}
              </span>
              <span className="ml-2 text-foreground/90">
                {(i.endedAt ?? i.createdAt).toISOString().slice(0, 16)}
              </span>
            </Link>
          ))}
          {past.length === 0 && (
            <div className="px-3 py-4 text-xs text-muted-foreground">
              No past meetings yet.
            </div>
          )}
        </div>
      </section>

      <p className="text-xs text-muted-foreground">
        <Link
          href={`/spaces/${spaceId}/projects/${projectId}/participants`}
          className="text-muted-foreground hover:text-foreground"
        >
          ← Back to participants
        </Link>
      </p>
    </div>
  );
}
