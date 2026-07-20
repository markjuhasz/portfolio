import { redirect } from "next/navigation";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

/** Summaries removed from IA; use Synthesis instead. */
export default async function OutcomesSummariesRedirect({ params }: PageParams) {
  const { spaceId, projectId } = await params;
  redirect(`/spaces/${spaceId}/projects/${projectId}/outcomes/synthesis`);
}
