import { redirect } from "next/navigation";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** Canonical UI lives at /synthesis/workbench-pro; this keeps /workbench/pro links working. */
export default async function WorkbenchProLegacyRedirect({
  params,
  searchParams
}: PageParams) {
  const { spaceId, projectId } = await params;
  const sp = await searchParams;
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) {
    if (v === undefined) continue;
    if (Array.isArray(v)) {
      for (const x of v) u.append(k, x);
    } else {
      u.set(k, v);
    }
  }
  const q = u.toString();
  redirect(
    `/spaces/${spaceId}/projects/${projectId}/synthesis/workbench-pro${q ? `?${q}` : ""}`
  );
}
