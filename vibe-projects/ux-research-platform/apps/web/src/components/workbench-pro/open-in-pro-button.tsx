"use client";

import { useRouter } from "next/navigation";
import { Button } from "@web/components/ui/button";
import {
  HYDRATE_STORAGE_KEY,
  legacyFormToWorkflowGraph
} from "@web/lib/legacy-workflow-convert";

type Props = {
  spaceId: string;
  projectId: string;
  formId: string;
};

export function OpenInProButton({ spaceId, projectId, formId }: Props) {
  const router = useRouter();

  const onClick = () => {
    const form = document.getElementById(formId) as HTMLFormElement | null;
    if (!form) return;
    const fd = new FormData(form);
    const interviewIds = fd.getAll("interviewIds").map(v => String(v));
    const observationIds = fd.getAll("observationIds").map(v => String(v));
    const task = String(fd.get("task") ?? "");
    const roleProfileIdRaw = fd.get("roleProfileId");
    const roleProfileId =
      typeof roleProfileIdRaw === "string" && roleProfileIdRaw.trim()
        ? roleProfileIdRaw.trim()
        : null;

    const graph = legacyFormToWorkflowGraph({
      interviewIds,
      observationIds,
      task,
      roleProfileId
    });

    sessionStorage.setItem(
      HYDRATE_STORAGE_KEY,
      JSON.stringify({ spaceId, projectId, graph })
    );
    router.push(
      `/spaces/${spaceId}/projects/${projectId}/synthesis/workbench-pro?hydrate=1`
    );
  };

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="h-8 border-border/55 bg-card text-xs text-foreground"
      onClick={onClick}
    >
      Open in Pro
    </Button>
  );
}
