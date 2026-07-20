import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";
import { recomputeThemeRollups } from "@web/lib/theme-rollups";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

type DraftThemePayload = {
  id?: string;
  name?: string;
  description?: string;
  observationIds?: string[];
  obsIds?: string[];
  confidence?: number;
};

export async function POST(request: Request, { params }: RouteParams) {
  const { projectId } = await params;

  const contentType = request.headers.get("content-type") ?? "";
  const isForm =
    contentType.includes("application/x-www-form-urlencoded") ||
    contentType.includes("multipart/form-data");
  const form = isForm ? await request.formData().catch(() => null) : null;

  if (!form) {
    return NextResponse.json({ error: "Invalid form data" }, { status: 400 });
  }

  const spaceId = String(form.get("spaceId") ?? "").trim();
  const synthesisJobId = String(form.get("synthesisJobId") ?? "").trim();
  const workflowOutputNodeId = String(
    form.get("workflowOutputNodeId") ?? ""
  ).trim();

  if (!synthesisJobId || !workflowOutputNodeId) {
    return NextResponse.json(
      { error: "Missing synthesisJobId or workflowOutputNodeId" },
      { status: 400 }
    );
  }

  const job = await prisma.synthesisJob.findUnique({
    where: { id: synthesisJobId }
  });

  if (!job || job.projectId !== projectId) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }

  const od = job.outputData as Record<string, unknown> | null;
  const wno = od?.workflowNodeOutputs as
    | Record<string, { raw?: string; parsed?: unknown }>
    | undefined;
  const nodeOut = wno?.[workflowOutputNodeId];
  const parsed = nodeOut?.parsed as Record<string, unknown> | undefined;
  const rawList = parsed && Array.isArray(parsed.draftThemes)
    ? parsed.draftThemes
    : [];

  const draftThemes: DraftThemePayload[] = rawList.filter(
    (x): x is DraftThemePayload => !!x && typeof x === "object"
  );

  if (draftThemes.length === 0) {
    return NextResponse.json(
      { error: "No draftThemes in workflow output" },
      { status: 400 }
    );
  }

  const allObsIds = new Set<string>();
  for (const dt of draftThemes) {
    const ids = Array.isArray(dt.observationIds)
      ? dt.observationIds
      : Array.isArray(dt.obsIds)
        ? dt.obsIds
        : [];
    for (const id of ids) {
      if (typeof id === "string" && id.trim()) allObsIds.add(id.trim());
    }
  }

  const validObs = await prisma.observation.findMany({
    where: { projectId, id: { in: [...allObsIds] } },
    select: { id: true }
  });
  const validSet = new Set(validObs.map(o => o.id));

  const createdThemeIds: string[] = [];

  await prisma.$transaction(async tx => {
    await tx.observationTheme.deleteMany({
      where: {
        observationId: { in: [...validSet] }
      }
    });

    const assignedObs = new Set<string>();

    for (const dt of draftThemes) {
      const name =
        typeof dt.name === "string" && dt.name.trim()
          ? dt.name.trim().slice(0, 500)
          : "Theme";

      const theme = await tx.theme.create({
        data: {
          projectId,
          name,
          status: "active"
        }
      });
      createdThemeIds.push(theme.id);

      const ids = Array.isArray(dt.observationIds)
        ? dt.observationIds
        : Array.isArray(dt.obsIds)
          ? dt.obsIds
          : [];
      let sortOrder = 0;
      for (const oid of ids) {
        if (typeof oid !== "string" || !validSet.has(oid)) continue;
        if (assignedObs.has(oid)) continue;
        assignedObs.add(oid);
        await tx.observationTheme.create({
          data: {
            observationId: oid,
            themeId: theme.id,
            sortOrder: sortOrder++
          }
        });
      }
    }

    await tx.draftTheme.deleteMany({
      where: { sourceSynthesisJobId: synthesisJobId }
    });
  });

  await recomputeThemeRollups(prisma, createdThemeIds);

  const url = new URL(request.url);
  const dest = spaceId
    ? `${url.origin}/spaces/${spaceId}/projects/${projectId}/themes`
    : `${url.origin}/projects/${projectId}/themes`;
  return NextResponse.redirect(dest, 303);
}
