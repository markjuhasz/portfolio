import { redirect } from "next/navigation";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

/** Canonical list lives under Outcomes; keep this route as a permanent redirect. */
export default async function ObservationsListRedirect({ params }: PageParams) {
  const { spaceId, projectId } = await params;
  redirect(`/spaces/${spaceId}/projects/${projectId}/outcomes/observations`);
}
