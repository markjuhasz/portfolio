import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

const DEFAULT_README_TEMPLATE = `# Overview

TBD

## Product area and scope

TBD

## Problem framing

TBD

## Users and segments

- 

## Jobs-to-be-done

- 

## Known pain points

- 

## Hypotheses

- 

## Research questions

- 

## Decision log

- `;

export async function POST(request: Request, { params }: RouteParams) {
  const { projectId } = await params;

  const contentType = request.headers.get("content-type") ?? "";
  let title: string | undefined;
  let contentMarkdown: string | undefined;
  let changeSummary: string | undefined;
  let source: string | undefined;
  let spaceId: string | undefined;

  if (contentType.includes("application/json")) {
    const body = await request.json().catch(() => ({}));
    title = body.title;
    contentMarkdown = body.contentMarkdown;
    changeSummary = body.changeSummary;
    source = body.source;
  } else {
    const form = await request.formData().catch(() => null);
    if (form) {
      title = form.get("title") as string | undefined;
      contentMarkdown = form.get("contentMarkdown") as string | undefined;
      changeSummary = form.get("changeSummary") as string | undefined;
      source = (form.get("source") as string) ?? "human";
      spaceId = form.get("spaceId") as string | undefined;
    }
  }

  const project = await prisma.project.findUnique({
    where: { id: projectId }
  });

  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const readme = await prisma.projectReadme.upsert({
    where: { projectId },
    update: {},
    create: {
      projectId
    }
  });

  const existingRevisionsCount = await prisma.projectReadmeRevision.count({
    where: { projectReadmeId: readme.id }
  });

  const versionNumber = existingRevisionsCount + 1;
  const markdown =
    contentMarkdown && contentMarkdown.trim().length > 0
      ? contentMarkdown
      : DEFAULT_README_TEMPLATE;

  const revision = await prisma.projectReadmeRevision.create({
    data: {
      projectReadmeId: readme.id,
      versionNumber,
      title: title ?? project.name,
      contentMarkdown: markdown,
      changeSummary,
      source: source ?? "human"
    }
  });

  await prisma.projectReadme.update({
    where: { id: readme.id },
    data: {
      currentRevisionId: revision.id
    }
  });

  if (spaceId) {
    return NextResponse.redirect(
      new URL(`/spaces/${spaceId}/projects/${projectId}/readme`, request.url),
      303
    );
  }
  return NextResponse.json(revision, { status: 201 });
}

