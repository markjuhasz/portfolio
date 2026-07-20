import { redirect } from "next/navigation";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

/** Legacy path: code groups live under Processing next to Codebook. */
export default async function AnalysisCodeGroupsRedirect({ params }: PageParams) {
  const { spaceId, projectId } = await params;
  redirect(`/spaces/${spaceId}/projects/${projectId}/processing/code-groups`);
}
