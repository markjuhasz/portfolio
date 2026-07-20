import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";
import { recomputeCodeCooccurrenceStats } from "@web/lib/coding-analytics";

type RouteParams = {
  params: Promise<{ projectId: string; suggestionId: string }>;
};

export async function PATCH(request: Request, { params }: RouteParams) {
  const { projectId, suggestionId } = await params;
  const body = (await request.json().catch(() => null)) as
    | { action?: "accept" | "reject" }
    | null;
  const action = body?.action;
  if (action !== "accept" && action !== "reject") {
    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  }

  const suggestion = await prisma.codeSuggestion.findFirst({
    where: { id: suggestionId, projectId }
  });
  if (!suggestion) {
    return NextResponse.json({ error: "Suggestion not found" }, { status: 404 });
  }

  await prisma.$transaction(async tx => {
    await tx.codeSuggestion.update({
      where: { id: suggestionId },
      data: { status: action === "accept" ? "accepted" : "rejected" }
    });

    if (action === "accept") {
      await tx.chunkCodeAssignment.upsert({
        where: {
          chunkId_codeId: { chunkId: suggestion.chunkId, codeId: suggestion.codeId }
        },
        create: {
          chunkId: suggestion.chunkId,
          codeId: suggestion.codeId,
          source: "ai-suggestion",
          confidence: suggestion.confidence ?? null
        },
        update: {
          source: "ai-suggestion",
          confidence: suggestion.confidence ?? null
        }
      });
    }
  });

  if (action === "accept") {
    await recomputeCodeCooccurrenceStats(prisma, projectId);
  }

  return NextResponse.json({ ok: true });
}
