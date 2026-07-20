import { redirect } from "next/navigation";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

export default async function EvidenceHubPage({ params }: PageParams) {
  const { spaceId, projectId } = await params;
  // Legacy route redirect: Evidence moved under Collecting.
  redirect(`/spaces/${spaceId}/projects/${projectId}/collecting/evidence`);
}
