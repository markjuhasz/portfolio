"use server";

import type { Prisma } from "@prisma/client";
import { recordProjectActivity } from "@db/project-activity";
import { prisma } from "@web/lib/prisma";
import { queueOpenVikingMemorySync } from "@web/lib/openviking-memory-queue";
import { redirect } from "next/navigation";

function linesToStringArray(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);
}

export async function createPersona(formData: FormData) {
  const projectId = formData.get("projectId") as string;
  const spaceId = formData.get("spaceId") as string;
  const name = (formData.get("name") as string)?.trim() ?? "";
  const demographics = (formData.get("demographics") as string)?.trim() || null;
  const behaviors = (formData.get("behaviors") as string)?.trim() || null;
  const goals = linesToStringArray(String(formData.get("goalsText") ?? ""));
  const painPoints = linesToStringArray(String(formData.get("painPointsText") ?? ""));
  const quoteHints = linesToStringArray(String(formData.get("quoteHintsText") ?? ""));

  if (!projectId || !spaceId) return;
  if (!name) return;

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true }
  });
  if (!project) return;

  const agg = await prisma.persona.aggregate({
    where: { projectId },
    _max: { sortOrder: true }
  });
  const sortOrder = (agg._max.sortOrder ?? -1) + 1;

  const row = await prisma.persona.create({
    data: {
      projectId,
      name,
      demographics,
      behaviors,
      goals: goals as Prisma.InputJsonValue,
      painPoints: painPoints as Prisma.InputJsonValue,
      quoteHints: quoteHints as Prisma.InputJsonValue,
      sortOrder
    }
  });

  try {
    await recordProjectActivity(prisma, {
      projectId,
      kind: "persona_created",
      entityType: "persona",
      entityId: row.id,
      summary: `Persona created: ${row.name}`
    });
  } catch (e) {
    console.warn("[project-activity] persona_created failed:", e);
  }
  void queueOpenVikingMemorySync(projectId).catch(err =>
    console.warn("[openviking-memory] queue failed:", err)
  );

  redirect(
    `/spaces/${spaceId}/projects/${projectId}/deliverables/personas/${row.id}`
  );
}
