import { redirect } from "next/navigation";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

export default async function ResearchQuestionsStubPage({ params }: PageParams) {
  const { spaceId, projectId } = await params;
  // Legacy route redirect: moved to /collecting/planning/research-questions.
  redirect(`/spaces/${spaceId}/projects/${projectId}/collecting/planning/research-questions`);
}
