import { NextResponse } from "next/server";
import { prisma } from "@web/lib/prisma";
import { readOpenViking02ContextPack } from "@web/lib/openviking-02-context-read";
import {
  isOpenVikingEnabled,
  isVikingUriInProject,
  openVikingContentReadResilient,
  openVikingHealth,
  openVikingOptsFromRequest
} from "@web/lib/openviking-chat";

const MAX_OPENVIKING_RESPONSE_CHARS = 500_000;

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

/**
 * Lazy full L2 read for a Viking URI under this project (synthesis / interview packs, etc.).
 * Response shape matches evidence-chain for the sources drawer.
 */
export async function GET(request: Request, { params }: RouteParams) {
  const { projectId } = await params;
  const uri = new URL(request.url).searchParams.get("uri")?.trim() ?? "";
  if (!uri) {
    return NextResponse.json({ error: "Missing uri query parameter" }, { status: 400 });
  }
  if (!isVikingUriInProject(projectId, uri)) {
    return NextResponse.json({ error: "URI not allowed for this project" }, { status: 403 });
  }

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true }
  });
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const ovOpts = openVikingOptsFromRequest(request);

  if (!isOpenVikingEnabled() || !(await openVikingHealth(ovOpts))) {
    return NextResponse.json(
      { error: "OpenViking unavailable", chain: [], fullText: "", links: {} },
      { status: 503 }
    );
  }

  try {
    const pack = await readOpenViking02ContextPack(uri, ovOpts);
    if (pack) {
      let fullText = pack.fullText;
      if (!fullText) {
        fullText = (await openVikingContentReadResilient(uri, ovOpts)).replace(/\r\n/g, "\n");
      }
      fullText = fullText.slice(0, MAX_OPENVIKING_RESPONSE_CHARS);
      return NextResponse.json({
        chain: [],
        fullText,
        ...(pack.readerHeader ? { readerHeader: pack.readerHeader } : {}),
        links: {}
      });
    }

    const raw = await openVikingContentReadResilient(uri, ovOpts);
    const fullText = raw.replace(/\r\n/g, "\n").slice(0, MAX_OPENVIKING_RESPONSE_CHARS);
    return NextResponse.json({ chain: [], fullText, links: {} });
  } catch (e) {
    return NextResponse.json(
      {
        error: e instanceof Error ? e.message : String(e),
        chain: [],
        fullText: "",
        links: {}
      },
      { status: 502 }
    );
  }
}
