import { redirect } from "next/navigation";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

export default async function OutcomesRoadmapPage({ params }: PageParams) {
  const { spaceId, projectId } = await params;
  redirect(`/spaces/${spaceId}/projects/${projectId}/outcomes/recommendations`);
}
