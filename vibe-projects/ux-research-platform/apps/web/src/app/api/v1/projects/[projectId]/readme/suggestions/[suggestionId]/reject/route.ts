import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string; suggestionId: string }>;
};

export async function POST(
  _request: Request,
  { params }: RouteParams
) {
  const { projectId, suggestionId } = await params;

  const suggestion = await prisma.projectReadmeSuggestion.findFirst({
    where: {
      id: suggestionId,
      readme: { projectId }
    }
  });

  if (!suggestion) {
    return NextResponse.json(
      { error: "Suggestion not found" },
      { status: 404 }
    );
  }

  if (suggestion.status !== "pending") {
    return NextResponse.json(
      { error: "Suggestion already accepted or rejected" },
      { status: 400 }
    );
  }

  await prisma.projectReadmeSuggestion.update({
    where: { id: suggestionId },
    data: { status: "rejected" }
  });

  return NextResponse.json({ ok: true, status: "rejected" });
}
