"use client";

import { usePathname } from "next/navigation";

import { GlobalSidebar } from "@web/components/global-sidebar";
import { ProjectSidebar } from "@web/components/project-sidebar";
import { parseProjectRoute } from "@web/lib/project-path";

type AppSidebarProps = {
  openVikingEnabled?: boolean;
  safeLocalMode?: boolean;
};

export function AppSidebar({
  openVikingEnabled = false,
  safeLocalMode = false
}: AppSidebarProps) {
  const pathname = usePathname() ?? "";
  const ctx = parseProjectRoute(pathname);

  if (ctx) {
    return (
      <ProjectSidebar
        spaceId={ctx.spaceId}
        projectId={ctx.projectId}
        openVikingEnabled={openVikingEnabled}
        safeLocalMode={safeLocalMode}
      />
    );
  }

  return <GlobalSidebar />;
}
