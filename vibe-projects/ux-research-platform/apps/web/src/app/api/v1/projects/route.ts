import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";
import { allocateProjectSlug, slugFromName } from "@web/lib/project-slug";

async function resolveTargetOrganization(
  organizationId: string | undefined
): Promise<{ id: string; slug: string } | NextResponse> {
  if (organizationId) {
    const org = await prisma.organization.findUnique({
      where: { id: organizationId },
      select: { id: true, slug: true }
    });
    if (!org) {
      return NextResponse.json({ error: "organization not found" }, { status: 404 });
    }
    return org;
  }

  const defaultSlug = "default-space";
  const existing = await prisma.organization.findUnique({
    where: { slug: defaultSlug },
    select: { id: true, slug: true }
  });

  if (existing) {
    return existing;
  }

  const created = await prisma.organization.create({
    data: {
      name: "Default Space",
      slug: defaultSlug
    },
    select: { id: true, slug: true }
  });
  return created;
}

export async function POST(request: Request) {
  const contentType = request.headers.get("content-type") ?? "";
  const acceptHeader = request.headers.get("accept") ?? "";

  let body: Record<string, unknown> = {};

  if (contentType.includes("application/json")) {
    body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  } else if (contentType.includes("application/x-www-form-urlencoded")) {
    const formData = await request.formData();
    body = Object.fromEntries(formData.entries()) as Record<string, unknown>;
  }

  const organizationId = body.organizationId as string | undefined;
  const nameRaw = body.name;
  const slugRaw = body.slug;
  const productAreaRaw = body.productArea;

  const name =
    typeof nameRaw === "string" ? nameRaw.trim() : String(nameRaw ?? "").trim();

  if (!name) {
    return NextResponse.json({ error: "name is required" }, { status: 400 });
  }

  const slugOverride =
    typeof slugRaw === "string" && slugRaw.trim().length > 0
      ? slugRaw.trim()
      : undefined;

  const productArea =
    typeof productAreaRaw === "string" && productAreaRaw.trim().length > 0
      ? productAreaRaw.trim()
      : undefined;

  const orgResult = await resolveTargetOrganization(organizationId);
  if (orgResult instanceof NextResponse) {
    return orgResult;
  }
  const { id: orgId, slug: organizationSlug } = orgResult;

  const baseSlug = slugFromName(slugOverride ?? name);

  const existingSlugs = await prisma.project.findMany({
    where: { organizationId: orgId },
    select: { slug: true }
  });
  const taken = new Set(existingSlugs.map(p => p.slug));

  let finalSlug: string;
  try {
    finalSlug = allocateProjectSlug(baseSlug, taken);
  } catch {
    return NextResponse.json(
      { error: "Could not allocate a unique slug for this organization" },
      { status: 409 }
    );
  }

  const project = await prisma.project.create({
    data: {
      organizationId: orgId,
      name,
      slug: finalSlug,
      status: "active",
      productArea
    }
  });

  await prisma.projectReadme.create({
    data: {
      projectId: project.id
    }
  });

  const wantsHtml =
    !acceptHeader ||
    acceptHeader.includes("text/html") ||
    contentType.includes("application/x-www-form-urlencoded");

  if (wantsHtml) {
    const url = `/spaces/${organizationSlug}/projects/${project.id}`;
    return NextResponse.redirect(new URL(url, request.url), { status: 303 });
  }

  return NextResponse.json(
    {
      ...project,
      organizationSlug
    },
    { status: 201 }
  );
}

export async function GET() {
  const projects = await prisma.project.findMany({
    orderBy: { createdAt: "desc" },
    take: 50,
    include: {
      organization: {
        select: { id: true, name: true, slug: true }
      }
    }
  });

  return NextResponse.json(projects);
}
