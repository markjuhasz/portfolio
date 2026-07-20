import { redirect } from "next/navigation";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

export default async function OutcomesJourneyMapsPage({ params }: PageParams) {
  const { spaceId, projectId } = await params;
  redirect(`/spaces/${spaceId}/projects/${projectId}/library/journey-maps`);
}
