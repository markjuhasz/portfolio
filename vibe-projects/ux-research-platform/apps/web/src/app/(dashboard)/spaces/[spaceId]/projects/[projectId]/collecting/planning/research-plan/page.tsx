import { redirect } from "next/navigation";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

export default async function CollectingPlanningResearchPlanPage({ params }: PageParams) {
  const { spaceId, projectId } = await params;
  // URL breaking change note: Research plans moved from /discover/research-plans to /collecting/planning/research-plan.
  redirect(`/spaces/${spaceId}/projects/${projectId}/discover/research-plans`);
}
