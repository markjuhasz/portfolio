import { NextResponse } from "next/server";
import { loadProjectMapData } from "@web/lib/project-map-data";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

export async function GET(_request: Request, { params }: RouteParams) {
  const { projectId } = await params;
  const data = await loadProjectMapData(projectId);
  return NextResponse.json(data);
}
