import { redirect } from "next/navigation";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

/** Hub removed; persona/journey detail URLs under /deliverables/… still work. */
export default async function DeliverablesHubRedirect({ params }: PageParams) {
  const { spaceId, projectId } = await params;
  redirect(`/spaces/${spaceId}/projects/${projectId}/outcomes/synthesis`);
}
