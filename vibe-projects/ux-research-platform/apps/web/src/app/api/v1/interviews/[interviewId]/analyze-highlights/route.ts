import { NextResponse } from "next/server";
import { Queue } from "bullmq";
type RouteParams = {
  params: Promise<{ interviewId: string }>;
};

function getConnection() {
  return {
    host: process.env.REDIS_HOST ?? "127.0.0.1",
    port: Number(process.env.REDIS_PORT ?? "6379"),
    password: process.env.REDIS_PASSWORD
  };
}

export async function POST(request: Request, { params }: RouteParams) {
  const { interviewId } = await params;

  const contentType = request.headers.get("content-type") ?? "";
  const isForm =
    contentType.includes("application/x-www-form-urlencoded") ||
    contentType.includes("multipart/form-data");
  const form = isForm ? await request.formData().catch(() => null) : null;
  const spaceId = form?.get("spaceId") as string | null;
  const projectId = form?.get("projectId") as string | null;
  const themeIds =
    form?.getAll("themeIds").map(v => String(v)).filter(Boolean) ?? [];

  const connection = getConnection();
  try {
    const queue = new Queue("interview-analysis", { connection });
    await queue.add("analyze", {
      interviewId,
      mode: "highlights",
      themeIds
    });
    await queue.close();
  } catch (err) {
    console.error(
      "[analyze-highlights] Queue connection failed:",
      err instanceof Error ? err.message : String(err),
      "| host:",
      connection.host,
      "port:",
      connection.port
    );
    if (spaceId && projectId) {
      const url = new URL(request.url);
      const base = `${url.origin}/spaces/${spaceId}/projects/${projectId}/interviews/${interviewId}`;
      return NextResponse.redirect(`${base}?highlights=unavailable`, 303);
    }
    return NextResponse.json(
      { error: "Queue unavailable", detail: "Redis not running or unreachable" },
      { status: 503 }
    );
  }

  if (spaceId && projectId) {
    const url = new URL(request.url);
    const base = `${url.origin}/spaces/${spaceId}/projects/${projectId}/interviews/${interviewId}`;
    return NextResponse.redirect(`${base}?highlights=queued`, 303);
  }

  return NextResponse.json({ status: "queued" }, { status: 202 });
}

