import { NextResponse } from "next/server";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

export async function POST(_request: Request, { params }: RouteParams) {
  await params;
  return NextResponse.json(
    { error: "Insights model removed; nothing to delete." },
    { status: 410 }
  );
}
