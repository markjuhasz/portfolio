import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";
import { setCodeDeprecation } from "@web/lib/code-operations";

type RouteParams = {
  params: Promise<{ projectId: string; codeId: string }>;
};

export async function PATCH(request: Request, { params }: RouteParams) {
  const { projectId, codeId } = await params;
  const body = (await request.json().catch(() => null)) as
    | {
        deprecated?: boolean;
        supersededByCodeId?: string | null;
      }
    | null;

  if (body == null || typeof body.deprecated !== "boolean") {
    return NextResponse.json(
      { error: "Body must include deprecated: boolean" },
      { status: 400 }
    );
  }

  const deprecatedFlag = body.deprecated;

  const superseded =
    typeof body.supersededByCodeId === "string" && body.supersededByCodeId.trim()
      ? body.supersededByCodeId.trim()
      : null;

  try {
    await prisma.$transaction(async tx => {
      await setCodeDeprecation(tx, {
        projectId,
        codeId,
        deprecated: deprecatedFlag,
        supersededByCodeId: superseded
      });
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Update failed";
    return NextResponse.json({ error: msg }, { status: 400 });
  }

  const row = await prisma.code.findFirst({
    where: { id: codeId, projectId },
    select: {
      id: true,
      label: true,
      description: true,
      codebookId: true,
      deprecatedAt: true,
      supersededByCodeId: true
    }
  });

  return NextResponse.json({ code: row });
}
