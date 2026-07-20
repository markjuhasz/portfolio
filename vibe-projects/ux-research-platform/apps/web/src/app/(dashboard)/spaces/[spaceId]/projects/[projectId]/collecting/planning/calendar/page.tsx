import { renderProjectPlaceholder } from "@web/lib/render-project-placeholder";

export const dynamic = "force-dynamic";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

export default async function CollectingPlanningCalendarPage({ params }: PageParams) {
  return renderProjectPlaceholder(params, {
    title: "Collecting · Calendar",
    breadcrumbLabel: "Collecting / Planning / Calendar",
    description: "Collection scheduling view. TODO: plug interview/session calendar widgets."
  });
}
