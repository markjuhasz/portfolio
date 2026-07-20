import { redirect } from "next/navigation";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
  searchParams: Promise<{ interviews?: string }>;
};

/** @deprecated Use Processing → Coding → Chunk Library */
export default async function LegacyChunksCatalogRedirect({ params, searchParams }: PageParams) {
  const { spaceId, projectId } = await params;
  const sp = await searchParams;
  const q = new URLSearchParams();
  if (sp.interviews) q.set("interviews", sp.interviews);
  const qs = q.toString();
  redirect(
    `/spaces/${spaceId}/projects/${projectId}/processing/coding/chunks${qs ? `?${qs}` : ""}`
  );
}
