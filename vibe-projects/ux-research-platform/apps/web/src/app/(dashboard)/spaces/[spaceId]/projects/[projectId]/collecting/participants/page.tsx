import { redirect } from "next/navigation";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

export default async function CollectingParticipantsPage({ params }: PageParams) {
  const { spaceId, projectId } = await params;
  // URL breaking change note: Participants moved under /collecting/participants from /participants.
  redirect(`/spaces/${spaceId}/projects/${projectId}/participants`);
}
