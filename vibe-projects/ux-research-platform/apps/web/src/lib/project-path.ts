/** Parse `/spaces/:spaceId/projects/:projectId/...` from the pathname. */
export function parseProjectRoute(pathname: string): {
  spaceId: string;
  projectId: string;
} | null {
  const n =
    pathname.length > 1 && pathname.endsWith("/")
      ? pathname.slice(0, -1)
      : pathname;
  const parts = n.split("/").filter(Boolean);
  const pi = parts.indexOf("projects");
  if (pi < 2 || pi >= parts.length - 1) {
    return null;
  }
  if (parts[0] !== "spaces") {
    return null;
  }
  const spaceId = parts[pi - 1];
  const projectId = parts[pi + 1];
  if (!spaceId || !projectId) {
    return null;
  }
  return { spaceId, projectId };
}
