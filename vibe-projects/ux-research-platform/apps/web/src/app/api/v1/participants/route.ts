import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";
import { recordProjectActivity } from "@db/project-activity";
import { queueOpenVikingMemorySync } from "@web/lib/openviking-memory-queue";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const projectId = searchParams.get("projectId") ?? undefined;

  const participants = await prisma.participant.findMany({
    where: projectId ? { projectId } : {},
    orderBy: { createdAt: "desc" }
  });

  return NextResponse.json(participants);
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));

  const {
    projectId,
    displayName,
    email,
    roleTitle,
    department,
    location,
    productExperience,
    usageContext,
    internalNotes,
    personaId: personaIdBody
  }: {
    projectId?: string;
    displayName?: string;
    email?: string;
    roleTitle?: string;
    department?: string;
    location?: string;
    productExperience?: string;
    usageContext?: string;
    internalNotes?: string;
    personaId?: string;
  } = body;

  if (!projectId) {
    return NextResponse.json(
      { error: "projectId is required" },
      { status: 400 }
    );
  }

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { organizationId: true }
  });
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  let personaId: string | null = null;
  if (typeof personaIdBody === "string" && personaIdBody.trim()) {
    const persona = await prisma.persona.findFirst({
      where: { id: personaIdBody.trim(), projectId },
      select: { id: true }
    });
    personaId = persona?.id ?? null;
  }

  const participant = await prisma.participant.create({
    data: {
      organizationId: project.organizationId,
      projectId,
      displayName,
      email,
      roleTitle: typeof roleTitle === "string" ? roleTitle : null,
      department: typeof department === "string" ? department : null,
      location: typeof location === "string" ? location : null,
      productExperience:
        typeof productExperience === "string" ? productExperience : null,
      usageContext: typeof usageContext === "string" ? usageContext : null,
      internalNotes: typeof internalNotes === "string" ? internalNotes : null,
      personaId
    }
  });

  try {
    await recordProjectActivity(prisma, {
      projectId,
      kind: "participant_created",
      entityType: "participant",
      entityId: participant.id,
      summary: `Participant added: ${participant.displayName?.trim() || participant.email?.trim() || participant.id.slice(0, 8)}`
    });
  } catch (e) {
    console.warn("[project-activity] participant_created failed:", e);
  }
  void queueOpenVikingMemorySync(projectId).catch(err =>
    console.warn("[openviking-memory] queue failed:", err)
  );

  return NextResponse.json(participant, { status: 201 });
}

