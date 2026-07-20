"use server";

import { recordProjectActivity } from "@db/project-activity";
import { prisma } from "@web/lib/prisma";
import { queueOpenVikingMemorySync } from "@web/lib/openviking-memory-queue";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

function trimOrNull(v: FormDataEntryValue | null | undefined): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s.length > 0 ? s : null;
}

async function assertPersonaInProject(
  projectId: string,
  personaId: string | null
): Promise<string | null> {
  if (!personaId) return null;
  const p = await prisma.persona.findFirst({
    where: { id: personaId, projectId },
    select: { id: true }
  });
  return p?.id ?? null;
}

export async function createParticipant(formData: FormData) {
  const projectId = formData.get("projectId") as string;
  const spaceId = formData.get("spaceId") as string;
  const displayName = trimOrNull(formData.get("displayName"));
  const email = trimOrNull(formData.get("email"));
  const roleTitle = trimOrNull(formData.get("roleTitle"));
  const department = trimOrNull(formData.get("department"));
  const location = trimOrNull(formData.get("location"));
  const productExperience = trimOrNull(formData.get("productExperience"));
  const usageContext = trimOrNull(formData.get("usageContext"));
  const internalNotes = trimOrNull(formData.get("internalNotes"));
  const personaRaw = trimOrNull(formData.get("personaId"));

  if (!projectId || !spaceId) return;

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { organizationId: true }
  });
  if (!project) return;

  const personaId = await assertPersonaInProject(projectId, personaRaw);

  const participant = await prisma.participant.create({
    data: {
      projectId,
      organizationId: project.organizationId,
      displayName,
      email,
      roleTitle,
      department,
      location,
      productExperience,
      usageContext,
      internalNotes,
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

  redirect(`/spaces/${spaceId}/projects/${projectId}/participants`);
}

export async function updateParticipant(formData: FormData) {
  const projectId = formData.get("projectId") as string;
  const spaceId = formData.get("spaceId") as string;
  const participantId = formData.get("participantId") as string;

  if (!projectId || !spaceId || !participantId) return;

  const existing = await prisma.participant.findFirst({
    where: { id: participantId, projectId },
    select: { id: true }
  });
  if (!existing) return;

  const displayName = trimOrNull(formData.get("displayName"));
  const email = trimOrNull(formData.get("email"));
  const roleTitle = trimOrNull(formData.get("roleTitle"));
  const department = trimOrNull(formData.get("department"));
  const location = trimOrNull(formData.get("location"));
  const productExperience = trimOrNull(formData.get("productExperience"));
  const usageContext = trimOrNull(formData.get("usageContext"));
  const internalNotes = trimOrNull(formData.get("internalNotes"));
  const rawPersona = formData.get("personaId");
  let personaId: string | null = null;
  if (
    typeof rawPersona === "string" &&
    rawPersona.trim() &&
    rawPersona.trim() !== "__none__"
  ) {
    personaId = await assertPersonaInProject(projectId, rawPersona.trim());
  }

  await prisma.participant.update({
    where: { id: participantId },
    data: {
      displayName,
      email,
      roleTitle,
      department,
      location,
      productExperience,
      usageContext,
      internalNotes,
      personaId
    }
  });

  const detailPath = `/spaces/${spaceId}/projects/${projectId}/participants/${participantId}`;
  const listPath = `/spaces/${spaceId}/projects/${projectId}/participants`;
  revalidatePath(detailPath);
  revalidatePath(listPath);

  try {
    await recordProjectActivity(prisma, {
      projectId,
      kind: "participant_updated",
      entityType: "participant",
      entityId: participantId,
      summary: `Participant profile updated`
    });
  } catch (e) {
    console.warn("[project-activity] participant_updated failed:", e);
  }
  void queueOpenVikingMemorySync(projectId).catch(err =>
    console.warn("[openviking-memory] queue failed:", err)
  );

  redirect(detailPath);
}
