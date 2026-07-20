import { redirect } from "next/navigation";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string; themeId: string }>;
};

/** Legacy URL: taxonomy themes live under /themes, not /synthesis/themes. */
export default async function SynthesisThemeRedirect({ params }: PageParams) {
  const { spaceId, projectId, themeId } = await params;
  redirect(`/spaces/${spaceId}/projects/${projectId}/themes/${themeId}`);
}
