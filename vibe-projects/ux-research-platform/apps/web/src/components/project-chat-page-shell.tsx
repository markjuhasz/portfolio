"use client";

import type { ReactNode } from "react";
import { ProjectChatSourcesProvider } from "@web/components/project-chat-sources-context";
import { ProjectChatSourcesDrawer } from "@web/components/project-chat-sources-drawer";
import { ProjectChatPanel } from "@web/components/project-chat-panel";

type Props = {
  projectId: string;
  children: ReactNode;
  safeLocalMode?: boolean;
};

/**
 * Wraps project chat with sources drawer at viewport level (modal + independent scroll).
 */
export function ProjectChatPageShell({
  projectId,
  children,
  safeLocalMode = false
}: Props) {
  return (
    <ProjectChatSourcesProvider>
      <div className="relative flex flex-1 flex-col gap-6">
        {children}
        <ProjectChatPanel projectId={projectId} disabled={safeLocalMode} />
      </div>
      <ProjectChatSourcesDrawer />
    </ProjectChatSourcesProvider>
  );
}
