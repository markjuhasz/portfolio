import { redirect } from "next/navigation";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

export default async function DecisionsHubPage({ params }: PageParams) {
  const { spaceId, projectId } = await params;
  // Legacy route redirect: Decisions now lives under Outcomes recommendations.
  redirect(`/spaces/${spaceId}/projects/${projectId}/outcomes/recommendations`);
}
