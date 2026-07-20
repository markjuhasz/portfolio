/** Matches `ProjectDocument.origin` in DB */
export type ProjectDocumentOrigin = "pro_workbench" | "classic_workbench" | "manual";

export function displayOriginLabel(origin: string): string {
  switch (origin) {
    case "pro_workbench":
      return "Pro Workbench";
    case "classic_workbench":
      return "Classic workbench";
    case "manual":
      return "Manual";
    default:
      return origin;
  }
}
