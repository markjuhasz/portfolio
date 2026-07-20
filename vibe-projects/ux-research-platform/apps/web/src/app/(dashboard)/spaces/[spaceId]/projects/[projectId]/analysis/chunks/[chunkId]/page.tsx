import { redirect } from "next/navigation";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string; chunkId: string }>;
};

/** @deprecated Use Collecting → Evidence → Chunks */
export default async function LegacyChunkDetailRedirect({ params }: PageParams) {
  const { spaceId, projectId, chunkId } = await params;
  redirect(`/spaces/${spaceId}/projects/${projectId}/processing/coding/chunks/${chunkId}`);
}
