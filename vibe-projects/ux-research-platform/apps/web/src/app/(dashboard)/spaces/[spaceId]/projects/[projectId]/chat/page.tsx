import { prisma } from "@web/lib/prisma";
import { ProjectChatPageInfoTip } from "@web/components/project-chat-page-info-tip";
import { ProjectChatPageShell } from "@web/components/project-chat-page-shell";
import { isSafeLocalModeEnabled } from "@ai/safe-local-mode";

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
};

export default async function ProjectChatPage({ params }: PageParams) {
  const { spaceId, projectId } = await params;
  const safeLocalMode = isSafeLocalModeEnabled();

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, name: true, summary: true }
  });

  if (!project) {
    return (
      <div className="text-sm text-red-400">
        Project not found. Check the URL or create the project via the API.
      </div>
    );
  }

  return (
    <ProjectChatPageShell projectId={project.id} safeLocalMode={safeLocalMode}>
      <header className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Project chat
          </h1>
          <ProjectChatPageInfoTip />
        </div>
        {safeLocalMode && (
          <p className="text-xs text-amber-700 dark:text-amber-300">
            SAFE_LOCAL_MODE is enabled. Chat is visible for reference but
            cannot send requests.
          </p>
        )}
      </header>
    </ProjectChatPageShell>
  );
}

