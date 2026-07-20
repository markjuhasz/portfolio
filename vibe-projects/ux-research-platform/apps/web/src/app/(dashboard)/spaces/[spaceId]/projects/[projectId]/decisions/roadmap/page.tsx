import { redirect } from "next/navigation";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

export default async function DecisionsRoadmapAliasPage({ params }: PageParams) {
  const { spaceId, projectId } = await params;
  redirect(`/spaces/${spaceId}/projects/${projectId}/outcomes/recommendations`);
}
