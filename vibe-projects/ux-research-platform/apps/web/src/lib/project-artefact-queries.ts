import { prisma } from "@web/lib/prisma";

export function jsonStringList(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v.filter((x): x is string => typeof x === "string");
}

export async function getProjectArtefactMeta(projectId: string) {
  return prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, name: true }
  });
}

export async function getResearchPlansForProject(projectId: string) {
  return prisma.researchPlan.findMany({
    where: { projectId },
    orderBy: { createdAt: "desc" },
    take: 50
  });
}

export async function getPersonasForProject(projectId: string) {
  return prisma.persona.findMany({
    where: { projectId },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }]
  });
}

export async function getJourneyStepsForProject(projectId: string) {
  return prisma.journeyStep.findMany({
    where: { projectId },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }]
  });
}

export async function getUsabilityTasksForProject(projectId: string) {
  return prisma.usabilityTask.findMany({
    where: { projectId },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }]
  });
}
