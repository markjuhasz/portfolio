import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

export async function GET(_request: Request, { params }: RouteParams) {
  const { projectId } = await params;
  const rows = await prisma.codebook.findMany({
    where: { projectId },
    orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
    include: {
      codes: { orderBy: [{ sortOrder: "asc" }, { label: "asc" }] },
      sampleChunks: {
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        include: {
          codeLinks: {
            include: { code: { select: { id: true, label: true } } }
          }
        }
      }
    }
  });
  return NextResponse.json({ codebooks: rows });
}

export async function POST(request: Request, { params }: RouteParams) {
  const { projectId } = await params;
  const body = (await request.json().catch(() => null)) as
    | { name?: string; description?: string | null }
    | null;
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const description =
    typeof body?.description === "string" ? body.description : null;
  if (!name) {
    return NextResponse.json({ error: "Codebook name is required" }, { status: 400 });
  }

  const existing = await prisma.codebook.findFirst({
    where: { projectId, name: { equals: name, mode: "insensitive" } },
    select: { id: true }
  });
  if (existing) {
    return NextResponse.json({ error: "Codebook with this name already exists" }, { status: 409 });
  }

  const created = await prisma.$transaction(async tx => {
    const cb = await tx.codebook.create({
      data: { projectId, name, description },
      select: { id: true }
    });
    await tx.code.create({
      data: {
        projectId,
        codebookId: cb.id,
        label: "General",
        description: "Default fallback code",
        sortOrder: 0
      }
    });
    return tx.codebook.findUnique({
      where: { id: cb.id },
      include: {
        codes: { orderBy: [{ sortOrder: "asc" }, { label: "asc" }] },
        sampleChunks: {
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
          include: {
            codeLinks: {
              include: { code: { select: { id: true, label: true } } }
            }
          }
        }
      }
    });
  });

  return NextResponse.json(created, { status: 201 });
}

