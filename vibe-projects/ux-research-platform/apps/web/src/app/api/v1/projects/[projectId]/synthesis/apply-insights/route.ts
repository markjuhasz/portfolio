import { NextResponse } from "next/server";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

/** Insights were removed; use apply-observations instead. */
export async function POST(_request: Request, { params }: RouteParams) {
  await params;
  return NextResponse.json(
    {
      error:
        "Insights are no longer supported. Use synthesis → observations output and POST /synthesis/apply-observations."
    },
    { status: 410 }
  );
}
