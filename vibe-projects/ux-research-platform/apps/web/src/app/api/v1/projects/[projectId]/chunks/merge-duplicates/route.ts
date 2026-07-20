import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

function normalizeChunkText(text: string): string {
  return text.replace(/\s+/g, " ").trim().toLowerCase();
}

export async function POST(_request: Request, { params }: RouteParams) {
  const { projectId } = await params;

  const chunks = await prisma.analysisChunk.findMany({
    where: { projectId },
    orderBy: [{ createdAt: "asc" }],
    select: { id: true, text: true, createdAt: true }
  });

  const groups = new Map<string, { keepId: string; dupIds: string[] }>();
  for (const ch of chunks) {
    const key = normalizeChunkText(ch.text);
    if (!key) continue;
    const g = groups.get(key);
    if (!g) {
      groups.set(key, { keepId: ch.id, dupIds: [] });
    } else {
      g.dupIds.push(ch.id);
    }
  }

  const mergeGroups = [...groups.values()].filter(g => g.dupIds.length > 0);
  if (mergeGroups.length === 0) {
    return NextResponse.json({
      ok: true,
      mergedGroups: 0,
      removedChunks: 0,
      reassignedAssignments: 0,
      reassignedLinks: 0,
      removedDuplicateLinks: 0
    });
  }

  let removedChunks = 0;
  let reassignedAssignments = 0;
  let reassignedLinks = 0;
  let removedDuplicateLinks = 0;

  await prisma.$transaction(async tx => {
    for (const g of mergeGroups) {
      for (const dupId of g.dupIds) {
        const oldAssignments = await tx.chunkCodeAssignment.findMany({
          where: { chunkId: dupId },
          select: { codeId: true, confidence: true, source: true }
        });
        for (const a of oldAssignments) {
          await tx.chunkCodeAssignment.upsert({
            where: { chunkId_codeId: { chunkId: g.keepId, codeId: a.codeId } },
            create: {
              chunkId: g.keepId,
              codeId: a.codeId,
              confidence: a.confidence,
              source: a.source
            },
            update: {}
          });
          reassignedAssignments++;
        }

        const links = await tx.evidenceLink.findMany({
          where: {
            projectId,
            OR: [
              { fromEntityType: "analysis-chunk", fromEntityId: dupId },
              { toEntityType: "analysis-chunk", toEntityId: dupId }
            ]
          },
          select: {
            id: true,
            fromEntityType: true,
            fromEntityId: true,
            toEntityType: true,
            toEntityId: true
          }
        });
        for (const link of links) {
          const fromEntityId =
            link.fromEntityType === "analysis-chunk" && link.fromEntityId === dupId
              ? g.keepId
              : link.fromEntityId;
          const toEntityId =
            link.toEntityType === "analysis-chunk" && link.toEntityId === dupId
              ? g.keepId
              : link.toEntityId;
          await tx.evidenceLink.update({
            where: { id: link.id },
            data: { fromEntityId, toEntityId }
          });
          reassignedLinks++;
        }

        await tx.analysisChunk.delete({ where: { id: dupId } });
        removedChunks++;
      }
    }

    const allLinks = await tx.evidenceLink.findMany({
      where: { projectId },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        fromEntityType: true,
        fromEntityId: true,
        toEntityType: true,
        toEntityId: true
      }
    });
    const seen = new Map<string, string>();
    const dupLinkIds: string[] = [];
    for (const l of allLinks) {
      const key = `${l.fromEntityType}|${l.fromEntityId}|${l.toEntityType}|${l.toEntityId}`;
      if (!seen.has(key)) {
        seen.set(key, l.id);
      } else {
        dupLinkIds.push(l.id);
      }
    }
    if (dupLinkIds.length > 0) {
      await tx.evidenceLink.deleteMany({ where: { id: { in: dupLinkIds } } });
      removedDuplicateLinks = dupLinkIds.length;
    }
  });

  return NextResponse.json({
    ok: true,
    mergedGroups: mergeGroups.length,
    removedChunks,
    reassignedAssignments,
    reassignedLinks,
    removedDuplicateLinks
  });
}

