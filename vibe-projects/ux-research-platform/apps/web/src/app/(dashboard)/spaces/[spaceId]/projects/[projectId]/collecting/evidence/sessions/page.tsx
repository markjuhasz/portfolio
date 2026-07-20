import { redirect } from "next/navigation";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

export default async function CollectingEvidenceSessionsPage({ params }: PageParams) {
  const { spaceId, projectId } = await params;
  // URL breaking change note: Sessions now live under /collecting/evidence/sessions and replace "Interview" naming.
  redirect(`/spaces/${spaceId}/projects/${projectId}/interviews`);
}
