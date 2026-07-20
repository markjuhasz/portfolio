import { renderProjectPlaceholder } from "@web/lib/render-project-placeholder";

export const dynamic = "force-dynamic";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

export default async function CollectingPlanningResearchQuestionsPage({ params }: PageParams) {
  return renderProjectPlaceholder(params, {
    title: "Collecting · Research Questions",
    breadcrumbLabel: "Collecting / Planning / Research Questions",
    description:
      "Research intake and question framing for collection. TODO: mount existing brief/question components."
  });
}
