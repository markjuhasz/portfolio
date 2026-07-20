"use client";

import { useEffect } from "react";

type Props = {
  projectId: string;
  /** Max `createdAt` (ms) among AI suggestions present when the page was rendered. */
  baselineAiSuggestionMs: number;
  active: boolean;
  /** Which query param to strip after a new AI suggestion lands. */
  clearParam: "readmeRefresh" | "readmeBootstrap";
};

/**
 * When README AI refresh/bootstrap was just queued, poll until a new `source: ai` suggestion
 * appears, then reload without the queued banner param.
 */
export function ReadmeAiSuggestionPoller({
  projectId,
  baselineAiSuggestionMs,
  active,
  clearParam
}: Props) {
  useEffect(() => {
    if (!active) return;
    let cancelled = false;

    async function poll() {
      try {
        const res = await fetch(
          `/api/v1/projects/${encodeURIComponent(projectId)}/readme/suggestions`
        );
        if (!res.ok) return;
        const list = (await res.json()) as { createdAt: string; source: string }[];
        const newestAi = list
          .filter(s => s.source === "ai")
          .reduce((m, s) => Math.max(m, new Date(s.createdAt).getTime()), 0);
        if (!cancelled && newestAi > baselineAiSuggestionMs) {
          const url = new URL(window.location.href);
          url.searchParams.delete(clearParam);
          window.location.replace(url.toString());
          return;
        }
      } catch {
        /* retry */
      }
      if (!cancelled) {
        setTimeout(poll, 4000);
      }
    }

    poll();
    return () => {
      cancelled = true;
    };
  }, [projectId, baselineAiSuggestionMs, active, clearParam]);

  return null;
}
