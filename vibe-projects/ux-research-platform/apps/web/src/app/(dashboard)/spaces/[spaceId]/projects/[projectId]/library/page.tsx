import { redirect } from "next/navigation";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

export default async function LibraryHubPage({ params }: PageParams) {
  const { spaceId, projectId } = await params;
  // Legacy route redirect: Library content now appears under Outcomes.
  redirect(`/spaces/${spaceId}/projects/${projectId}/outcomes`);
}
