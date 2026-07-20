'use client';

import { useEffect } from "react";

type Props = {
  spaceId: string;
  projectId: string;
  jobId: string;
  status: string | null;
};

export function SynthesisJobWatcher({ spaceId, projectId, jobId, status }: Props) {
  useEffect(() => {
    if (!jobId) return;
    if (!status || status === "Completed" || status === "Failed") return;

    let cancelled = false;

    const interval = setInterval(async () => {
      try {
        const res = await fetch(
          `/api/v1/projects/${projectId}/synthesis/job?jobId=${encodeURIComponent(
            jobId
          )}`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled) return;

        if (data.status === "completed" || data.status === "failed") {
          const url = `/spaces/${spaceId}/projects/${projectId}/synthesis?jobId=${encodeURIComponent(
            jobId
          )}`;
          window.location.href = url;
        }
      } catch {
        // ignore transient errors
      }
    }, 4000);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [spaceId, projectId, jobId, status]);

  return null;
}

