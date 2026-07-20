import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

/** Create a new code in a codebook (in-vivo / quick-code from chunk UI). */
export async function POST(request: Request, { params }: RouteParams) {
  const { projectId } = await params;
  const body = (await request.json().catch(() => null)) as
    | { codebookId?: string; label?: string; description?: string | null }
    | null;

  const codebookId = typeof body?.codebookId === "string" ? body.codebookId.trim() : "";
  const label = typeof body?.label === "string" ? body.label.trim() : "";
  const description =
    typeof body?.description === "string" || body?.description === null
      ? body?.description ?? null
      : null;

  if (!codebookId || !label) {
    return NextResponse.json(
      { error: "codebookId and label are required" },
      { status: 400 }
    );
  }

  const book = await prisma.codebook.findFirst({
    where: { id: codebookId, projectId },
    select: { id: true }
  });
  if (!book) {
    return NextResponse.json({ error: "Codebook not found" }, { status: 404 });
  }

  const maxSort = await prisma.code.aggregate({
    where: { projectId, codebookId },
    _max: { sortOrder: true }
  });
  const sortOrder = (maxSort._max.sortOrder ?? -1) + 1;

  const code = await prisma.code.create({
    data: {
      projectId,
      codebookId,
      label,
      description,
      sortOrder
    },
    select: {
      id: true,
      label: true,
      description: true,
      codebookId: true,
      sortOrder: true,
      deprecatedAt: true,
      supersededByCodeId: true
    }
  });

  return NextResponse.json({ code }, { status: 201 });
}
