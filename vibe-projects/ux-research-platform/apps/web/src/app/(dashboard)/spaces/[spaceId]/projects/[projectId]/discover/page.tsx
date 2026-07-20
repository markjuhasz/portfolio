import { redirect } from "next/navigation";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

export default async function DiscoverHubPage({ params }: PageParams) {
  const { spaceId, projectId } = await params;
  // Legacy route redirect: Discover moved under Collecting/Planning.
  redirect(`/spaces/${spaceId}/projects/${projectId}/collecting/planning/research-questions`);
}
