import { EntireProjectSearchClient } from "./entire-project-search-client";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
  searchParams: Promise<{ q?: string; section?: string }>;
};

export default async function EntireProjectSearchPage({
  params,
  searchParams
}: PageParams) {
  const { spaceId, projectId } = await params;
  const { q = "", section = "" } = await searchParams;
  return (
    <EntireProjectSearchClient
      spaceId={spaceId}
      projectId={projectId}
      initialQuery={q}
      initialSection={section}
    />
  );
}
