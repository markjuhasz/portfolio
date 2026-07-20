import { redirect } from "next/navigation";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

/** @deprecated Use Collecting → Evidence → Chunks */
export default async function LegacyChunkCatalogRedirect({ params }: PageParams) {
  const { spaceId, projectId } = await params;
  redirect(`/spaces/${spaceId}/projects/${projectId}/processing/coding/chunks`);
}
