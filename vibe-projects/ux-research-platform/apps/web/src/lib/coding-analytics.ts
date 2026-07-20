import type { PrismaClient } from "@prisma/client";

export async function recomputeCodeCooccurrenceStats(
  prisma: PrismaClient,
  projectId: string
): Promise<void> {
  const chunks = await prisma.analysisChunk.findMany({
    where: { projectId },
    select: {
      id: true,
      pipelineType: true,
      method: true,
      participantId: true,
      assignments: { select: { codeId: true } }
    }
  });

  const codeUsage = new Map<string, number>();
  const pairCounts = new Map<string, number>();
  const byPipeline = new Map<string, Record<string, number>>();
  const byMethod = new Map<string, Record<string, number>>();
  const byParticipant = new Map<string, Record<string, number>>();

  for (const ch of chunks) {
    const codeIds = [...new Set(ch.assignments.map(a => a.codeId))].sort();
    for (const c of codeIds) {
      codeUsage.set(c, (codeUsage.get(c) ?? 0) + 1);
    }
    for (let i = 0; i < codeIds.length; i++) {
      for (let j = i + 1; j < codeIds.length; j++) {
        const codeAId = codeIds[i]!;
        const codeBId = codeIds[j]!;
        const key = `${codeAId}:${codeBId}`;
        pairCounts.set(key, (pairCounts.get(key) ?? 0) + 1);

        const p = ch.pipelineType ?? "unknown";
        const m = ch.method ?? "unknown";
        const pe = ch.participantId ?? "unknown";
        byPipeline.set(key, { ...(byPipeline.get(key) ?? {}), [p]: ((byPipeline.get(key) ?? {})[p] ?? 0) + 1 });
        byMethod.set(key, { ...(byMethod.get(key) ?? {}), [m]: ((byMethod.get(key) ?? {})[m] ?? 0) + 1 });
        byParticipant.set(key, {
          ...(byParticipant.get(key) ?? {}),
          [pe]: ((byParticipant.get(key) ?? {})[pe] ?? 0) + 1
        });
      }
    }
  }

  await prisma.codeCooccurrenceStat.deleteMany({ where: { projectId } });

  const writes = [...pairCounts.entries()].map(([key, chunkCount]) => {
    const [codeAId, codeBId] = key.split(":");
    const usageA = codeUsage.get(codeAId) ?? 0;
    const usageB = codeUsage.get(codeBId) ?? 0;
    const denom = Math.max(1, Math.min(usageA, usageB));
    const normalizedScore = chunkCount / denom;
    return prisma.codeCooccurrenceStat.create({
      data: {
        projectId,
        codeAId,
        codeBId,
        chunkCount,
        normalizedScore,
        byPipeline: byPipeline.get(key) ?? {},
        byMethod: byMethod.get(key) ?? {},
        byParticipant: byParticipant.get(key) ?? {}
      }
    });
  });

  if (writes.length > 0) {
    await prisma.$transaction(writes);
  }
}
