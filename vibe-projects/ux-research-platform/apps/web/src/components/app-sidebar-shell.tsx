"use client";

import type { ReactNode } from "react";

import { AppSidebar } from "@web/components/app-sidebar";
import {
  CommandPalette,
  QuickMenuButton
} from "@web/components/command-palette";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger
} from "@web/components/ui/sidebar";
import { SystemStatusIndicator } from "@web/components/system-status-indicator";
import { ThemeToggle } from "@web/components/theme-toggle";
import { WorkspaceOrgProjectBar } from "@web/components/workspace-org-project-bar";

type Props = {
  children: ReactNode;
  /** Server `OPENVIKING_ENABLED` — show OpenViking affordances where applicable. */
  openVikingEnabled?: boolean;
  /** Server `SAFE_LOCAL_MODE` — disables AI-driven navigation/actions in UI. */
  safeLocalMode?: boolean;
};

export function AppSidebarShell({
  children,
  openVikingEnabled = false,
  safeLocalMode = false
}: Props) {
  return (
    <SidebarProvider defaultOpen className="flex min-h-0 min-w-0 flex-1">
      <AppSidebar
        openVikingEnabled={openVikingEnabled}
        safeLocalMode={safeLocalMode}
      />
      <CommandPalette />
      <SidebarInset>
        <header className="flex h-12 shrink-0 items-center gap-2 bg-muted/20 px-3 sm:px-4">
          <div className="flex min-w-0 flex-1 items-center justify-center gap-2 sm:justify-start sm:pl-1">
            <SidebarTrigger
              className="md:hidden"
              aria-label="Toggle navigation menu"
            />
            <WorkspaceOrgProjectBar />
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-1.5">
            <SystemStatusIndicator />
            <QuickMenuButton />
            <ThemeToggle />
          </div>
        </header>
        <div className="mx-auto w-full max-w-[var(--app-shell-content-max)] flex-1 px-4 py-6 sm:px-6 lg:px-8 2xl:px-10">
          {children}
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
