import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";
import { addCodebookTagsFromEvidenceLinks } from "@web/lib/observation-codebook-tags";
import { recomputeThemeRollups } from "@web/lib/theme-rollups";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

type LinkPolarity = "PROVES" | "DISPROVES" | "NEUTRAL";

const POLARITIES = new Set<LinkPolarity>(["PROVES", "DISPROVES", "NEUTRAL"]);

function toNodeId(entityType: string, entityId: string): string {
  if (entityType === "analysis-chunk") return `evidence:analysis-chunk:${entityId}`;
  if (entityType === "highlight") return `evidence:highlight:${entityId}`;
  if (entityType === "manual-evidence") return `evidence:manual-evidence:${entityId}`;
  if (entityType === "survey-aggregate") return `evidence:survey-aggregate:${entityId}`;
  if (entityType === "survey-response") return `evidence:survey-response:${entityId}`;
  if (entityType === "observation") return `observation:${entityId}`;
  if (entityType === "recommendation" || entityType === "roadmap-item") {
    return `recommendation:${entityId}`;
  }
  return `${entityType}:${entityId}`;
}

function isEvidenceLinkDirectionAllowed(
  fromEntityType: string,
  toEntityType: string
): boolean {
  return (
    (fromEntityType === "analysis-chunk" && toEntityType === "observation") ||
    (fromEntityType === "manual-evidence" && toEntityType === "observation") ||
    (fromEntityType === "survey-aggregate" && toEntityType === "observation") ||
    (fromEntityType === "survey-response" && toEntityType === "observation") ||
    (fromEntityType === "observation" &&
      (toEntityType === "recommendation" || toEntityType === "roadmap-item"))
  );
}

function isHighlightObservationLink(fromEntityType: string, toEntityType: string): boolean {
  return fromEntityType === "highlight" && toEntityType === "observation";
}

export async function POST(request: Request, { params }: RouteParams) {
  const { projectId } = await params;
  const body = (await request.json().catch(() => null)) as
    | {
        fromEntityType?: string;
        fromEntityId?: string;
        toEntityType?: string;
        toEntityId?: string;
        polarity?: string;
        weight?: number | null;
      }
    | null;

  if (!body) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const fromEntityType = String(body.fromEntityType ?? "");
  const fromEntityId = String(body.fromEntityId ?? "");
  const toEntityType = String(body.toEntityType ?? "");
  const toEntityId = String(body.toEntityId ?? "");
  const rawPolarity = String(body.polarity ?? "PROVES");
  const polarity = POLARITIES.has(rawPolarity as LinkPolarity)
    ? (rawPolarity as LinkPolarity)
    : "PROVES";
  const weight = typeof body.weight === "number" && body.weight > 0 ? body.weight : 1;

  if (!fromEntityType || !fromEntityId || !toEntityType || !toEntityId) {
    return NextResponse.json({ error: "Missing link fields" }, { status: 400 });
  }

  const relationshipType =
    polarity === "DISPROVES" ? "contradicts" : polarity === "NEUTRAL" ? "related" : "supports";

  if (isHighlightObservationLink(fromEntityType, toEntityType)) {
    const [hl, obs] = await Promise.all([
      prisma.highlight.findFirst({
        where: { id: fromEntityId, projectId },
        select: { id: true }
      }),
      prisma.observation.findFirst({
        where: { id: toEntityId, projectId },
        select: { id: true }
      })
    ]);
    if (!hl || !obs) {
      return NextResponse.json(
        { error: "Source or target does not exist in this project." },
        { status: 404 }
      );
    }

    await prisma.observationHighlight.upsert({
      where: {
        observationId_highlightId: {
          observationId: toEntityId,
          highlightId: fromEntityId
        }
      },
      create: { observationId: toEntityId, highlightId: fromEntityId },
      update: {}
    });

    const existingHl = await prisma.evidenceLink.findFirst({
      where: {
        projectId,
        fromEntityType: "highlight",
        fromEntityId,
        toEntityType: "observation",
        toEntityId
      }
    });

    const link = existingHl
      ? await prisma.evidenceLink.update({
          where: { id: existingHl.id },
          data: {
            relationshipType,
            sourceMethod: "manual"
          }
        })
      : await prisma.evidenceLink.create({
          data: {
            projectId,
            fromEntityType: "highlight",
            fromEntityId,
            toEntityType: "observation",
            toEntityId,
            relationshipType,
            sourceMethod: "manual"
          }
        });

    await prisma.$executeRaw`
      UPDATE "EvidenceLink"
      SET "polarity" = ${polarity}, "weight" = ${weight}
      WHERE "id" = ${link.id}
    `;

    return NextResponse.json({
      ok: true,
      edge: {
        id: link.id,
        fromNodeId: toNodeId("highlight", fromEntityId),
        toNodeId: toNodeId("observation", toEntityId),
        polarity,
        weight
      }
    });
  }

  if (!isEvidenceLinkDirectionAllowed(fromEntityType, toEntityType)) {
    return NextResponse.json(
      {
        error:
          "Invalid direction. Allowed: highlight → observation, analysis chunk → observation, manual evidence → observation, survey evidence → observation, or observation → recommendation."
      },
      { status: 400 }
    );
  }

  const fromExistsPromise =
    fromEntityType === "analysis-chunk"
      ? prisma.analysisChunk.findFirst({ where: { id: fromEntityId, projectId }, select: { id: true } })
      : fromEntityType === "manual-evidence"
        ? prisma.manualEvidence.findFirst({
            where: { id: fromEntityId, projectId },
            select: { id: true }
          })
        : fromEntityType === "survey-aggregate" || fromEntityType === "survey-response"
          ? prisma.surveyEvidence.findFirst({
              where: { id: fromEntityId, projectId },
              select: { id: true }
            })
        : prisma.observation.findFirst({ where: { id: fromEntityId, projectId }, select: { id: true } });

  const [fromExists, toExists] = await Promise.all([
    fromExistsPromise,
    toEntityType === "observation"
      ? prisma.observation.findFirst({ where: { id: toEntityId, projectId }, select: { id: true } })
      : prisma.recommendation.findFirst({
          where: { id: toEntityId, projectId },
          select: { id: true }
        })
  ]);

  if (!fromExists || !toExists) {
    return NextResponse.json({ error: "Source or target does not exist in this project." }, { status: 404 });
  }

  const existing = await prisma.evidenceLink.findFirst({
    where: {
      projectId,
      fromEntityType,
      fromEntityId,
      toEntityType,
      toEntityId
    }
  });

  const link = existing
    ? await prisma.evidenceLink.update({
        where: { id: existing.id },
        data: {
          relationshipType,
          sourceMethod: "manual"
        }
      })
    : await prisma.evidenceLink.create({
        data: {
          projectId,
          fromEntityType,
          fromEntityId,
          toEntityType,
          toEntityId,
          relationshipType,
          sourceMethod: "manual"
        }
      });

  await prisma.$executeRaw`
    UPDATE "EvidenceLink"
    SET "polarity" = ${polarity}, "weight" = ${weight}
    WHERE "id" = ${link.id}
  `;

  if (fromEntityType === "analysis-chunk" && toEntityType === "observation") {
    const touched = await addCodebookTagsFromEvidenceLinks(prisma, {
      projectId,
      observationId: toEntityId
    });
    if (touched.length > 0) {
      await recomputeThemeRollups(prisma, touched);
    }
  }

  return NextResponse.json({
    ok: true,
    edge: {
      id: link.id,
      fromNodeId: toNodeId(fromEntityType, fromEntityId),
      toNodeId: toNodeId(toEntityType, toEntityId),
      polarity,
      weight
    }
  });
}

export async function DELETE(request: Request, { params }: RouteParams) {
  const { projectId } = await params;
  const body = (await request.json().catch(() => null)) as
    | {
        fromEntityType?: string;
        fromEntityId?: string;
        toEntityType?: string;
        toEntityId?: string;
      }
    | null;

  if (!body) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const fromEntityType = String(body.fromEntityType ?? "");
  const fromEntityId = String(body.fromEntityId ?? "");
  const toEntityType = String(body.toEntityType ?? "");
  const toEntityId = String(body.toEntityId ?? "");

  if (!fromEntityType || !fromEntityId || !toEntityType || !toEntityId) {
    return NextResponse.json({ error: "Missing link fields" }, { status: 400 });
  }

  if (isHighlightObservationLink(fromEntityType, toEntityType)) {
    const [hl, obs] = await Promise.all([
      prisma.highlight.findFirst({
        where: { id: fromEntityId, projectId },
        select: { id: true }
      }),
      prisma.observation.findFirst({
        where: { id: toEntityId, projectId },
        select: { id: true }
      })
    ]);
    if (!hl || !obs) {
      return NextResponse.json(
        { error: "Source or target does not exist in this project." },
        { status: 404 }
      );
    }
    await prisma.$transaction([
      prisma.observationHighlight.deleteMany({
        where: {
          observationId: toEntityId,
          highlightId: fromEntityId,
          observation: { projectId }
        }
      }),
      prisma.evidenceLink.deleteMany({
        where: {
          projectId,
          OR: [
            {
              fromEntityType: "highlight",
              fromEntityId,
              toEntityType: "observation",
              toEntityId
            },
            {
              fromEntityType: "observation",
              fromEntityId: toEntityId,
              toEntityType: "highlight",
              toEntityId: fromEntityId
            }
          ]
        }
      })
    ]);
    return NextResponse.json({ ok: true });
  }

  if (!isEvidenceLinkDirectionAllowed(fromEntityType, toEntityType)) {
    return NextResponse.json(
      {
        error:
          "Invalid direction. Allowed: highlight → observation, analysis chunk → observation, manual evidence → observation, survey evidence → observation, or observation → recommendation."
      },
      { status: 400 }
    );
  }

  if (fromEntityType === "analysis-chunk" && toEntityType === "observation") {
    await prisma.evidenceLink.deleteMany({
      where: {
        projectId,
        OR: [
          {
            fromEntityType: "analysis-chunk",
            fromEntityId,
            toEntityType: "observation",
            toEntityId
          },
          {
            fromEntityType: "observation",
            fromEntityId: toEntityId,
            toEntityType: "analysis-chunk",
            toEntityId: fromEntityId
          }
        ]
      }
    });
    return NextResponse.json({ ok: true });
  }

  if (fromEntityType === "manual-evidence" && toEntityType === "observation") {
    await prisma.evidenceLink.deleteMany({
      where: {
        projectId,
        OR: [
          {
            fromEntityType: "manual-evidence",
            fromEntityId,
            toEntityType: "observation",
            toEntityId
          },
          {
            fromEntityType: "observation",
            fromEntityId: toEntityId,
            toEntityType: "manual-evidence",
            toEntityId: fromEntityId
          }
        ]
      }
    });
    return NextResponse.json({ ok: true });
  }

  if (
    (fromEntityType === "survey-aggregate" || fromEntityType === "survey-response") &&
    toEntityType === "observation"
  ) {
    await prisma.evidenceLink.deleteMany({
      where: {
        projectId,
        OR: [
          {
            fromEntityType,
            fromEntityId,
            toEntityType: "observation",
            toEntityId
          },
          {
            fromEntityType: "observation",
            fromEntityId: toEntityId,
            toEntityType: fromEntityType,
            toEntityId: fromEntityId
          }
        ]
      }
    });
    return NextResponse.json({ ok: true });
  }

  if (
    fromEntityType === "observation" &&
    (toEntityType === "recommendation" || toEntityType === "roadmap-item")
  ) {
    const recTypeVariants = ["recommendation", "roadmap-item"] as const;
    await prisma.evidenceLink.deleteMany({
      where: {
        projectId,
        OR: [
          ...recTypeVariants.map(rt => ({
            fromEntityType: "observation" as const,
            fromEntityId,
            toEntityType: rt,
            toEntityId
          })),
          ...recTypeVariants.map(rt => ({
            fromEntityType: rt,
            fromEntityId: toEntityId,
            toEntityType: "observation" as const,
            toEntityId: fromEntityId
          }))
        ]
      }
    });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unsupported link pair for delete" }, { status: 400 });
}

