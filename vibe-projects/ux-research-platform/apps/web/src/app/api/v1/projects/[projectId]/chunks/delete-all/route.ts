import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

export async function POST(_request: Request, { params }: RouteParams) {
  const { projectId } = await params;

  await prisma.analysisChunk.deleteMany({
    where: { projectId }
  });

  return NextResponse.json({ ok: true });
}
