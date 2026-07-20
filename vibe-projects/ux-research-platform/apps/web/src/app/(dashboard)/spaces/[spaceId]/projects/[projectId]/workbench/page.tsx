import Link from "next/link";

import { renderProjectPlaceholder } from "@web/lib/render-project-placeholder";

export const dynamic = "force-dynamic";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

export default async function WorkbenchPlaceholderPage({ params }: PageParams) {
  return renderProjectPlaceholder(params, {
    title: "Workbench",
    breadcrumbLabel: "Workbench",
    description:
      "This section is a placeholder. The AI synthesis workbench is available now under Synthesis.",
    aside: ({ base }) => (
      <Link
        href={`${base}/synthesis`}
        className="text-foreground/90 underline underline-offset-2 hover:text-foreground"
      >
        Open Synthesis
      </Link>
    )
  });
}
