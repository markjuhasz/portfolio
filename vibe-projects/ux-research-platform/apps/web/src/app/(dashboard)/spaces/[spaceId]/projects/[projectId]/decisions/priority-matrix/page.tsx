import { renderProjectPlaceholder } from "@web/lib/render-project-placeholder";

export const dynamic = "force-dynamic";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

export default async function PriorityMatrixStubPage({ params }: PageParams) {
  return renderProjectPlaceholder(params, {
    title: "Priority Matrix",
    breadcrumbLabel: "Priority Matrix"
  });
}
