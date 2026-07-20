import { redirect } from "next/navigation";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
  searchParams?: Promise<{ jobId?: string }>;
};

export default async function SynthesisWorkbenchPage({
  params,
  searchParams
}: PageParams) {
  const { spaceId, projectId } = await params;
  const { jobId } = (await searchParams) ?? {};
  const query = jobId ? `?jobId=${encodeURIComponent(jobId)}` : "";
  redirect(`/spaces/${spaceId}/projects/${projectId}/synthesis${query}`);
}

