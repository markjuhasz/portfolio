"use client";

import { useCallback, useEffect, useState } from "react";

import type {
  CheckName,
  SystemStatusCheck,
  SystemStatusPayload
} from "@web/lib/system-status-probes";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger
} from "@web/components/ui/tooltip";
import { cn } from "@web/lib/utils";

const POLL_MS = 60_000;

const ROW_ORDER: CheckName[] = [
  "database",
  "worker",
  "ollama",
  "cloud",
  "google",
  "openviking"
];

const ROW_LABEL: Record<CheckName, string> = {
  database: "Database",
  worker: "Worker",
  ollama: "Ollama",
  cloud: "Cloud (Groq)",
  google: "Cloud (Google/Gemini)",
  openviking: "OpenViking"
};

function rowSummary(name: CheckName, c: SystemStatusCheck): string {
  if (c.skipped) {
    if (name === "ollama") return c.detail ?? "Not configured";
    if (name === "openviking") return c.detail ?? "Disabled";
    return c.detail ?? "—";
  }
  if (c.ok) return c.detail ?? "OK";
  const parts = [c.detail, c.error].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : "Error";
}

function rowTone(name: CheckName, c: SystemStatusCheck): "muted" | "ok" | "bad" {
  if (c.skipped) return "muted";
  if (
    !c.ok &&
    (name === "cloud" || name === "google" || name === "ollama") &&
    (c.detail ?? "").toLowerCase().includes("not configured")
  ) {
    return "muted";
  }
  return c.ok ? "ok" : "bad";
}

export function SystemStatusIndicator() {
  const [data, setData] = useState<SystemStatusPayload | null>(null);
  const [tick, setTick] = useState(0);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/system/status", { cache: "no-store" });
      const json = (await res.json()) as SystemStatusPayload;
      setData(json);
    } catch {
      setData({
        ok: false,
        checks: {
          database: {
            ok: false,
            detail: "Unreachable",
            error: "Could not reach status API"
          },
          worker: { ok: false, detail: "Unknown", error: "Could not reach status API" },
          ollama: { ok: false, skipped: true, detail: "Not configured" },
          cloud: { ok: false, skipped: false, detail: "Not configured" },
          google: { ok: false, skipped: false, detail: "Not configured" },
          openviking: { ok: false, skipped: true, detail: "Disabled" }
        }
      });
    }
  }, []);

  useEffect(() => {
    void fetchStatus();
  }, [fetchStatus, tick]);

  useEffect(() => {
    const id = window.setInterval(() => setTick(t => t + 1), POLL_MS);
    return () => window.clearInterval(id);
  }, []);

  const loading = data === null;
  const allOk = !loading && data.ok;
  const headline = loading ? "Checking…" : allOk ? "Status OK" : "Status error";

  const dotClass = loading
    ? "bg-muted-foreground/45"
    : allOk
      ? "bg-tertiary"
      : "bg-destructive";

  return (
    <Tooltip>
      <TooltipTrigger
        className="rounded-md ring-1 ring-transparent transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        render={
          <button
            type="button"
            onClick={() => void fetchStatus()}
            className="inline-flex max-w-[11rem] items-center gap-1.5 px-2 py-1 text-left text-xs text-muted-foreground hover:text-foreground"
            title="Click to refresh status"
            aria-live="polite"
          >
            <span className={cn("size-1.5 shrink-0 rounded-full", dotClass)} aria-hidden />
            <span className="min-w-0 truncate font-medium text-foreground/90">
              {headline}
            </span>
          </button>
        }
      />
      <TooltipContent
        side="bottom"
        align="end"
        sideOffset={6}
        className={cn(
          "max-w-[20rem] min-w-[17rem] flex-col items-stretch gap-0 border border-border/25 bg-popover/92 p-0 text-left text-popover-foreground shadow-lg backdrop-blur-md",
          "[&>svg]:hidden"
        )}
      >
        <div className="border-b border-border/20 px-3 py-2">
          <p className="text-[0.65rem] font-semibold uppercase tracking-wide text-muted-foreground">
            Services
          </p>
          <p className="text-[0.7rem] text-muted-foreground">
            LLM is OK if Ollama, Groq, or Google (Gemini) is configured. Hover for details.
          </p>
        </div>
        <ul className="divide-y divide-border/15 px-1 py-0.5">
          {ROW_ORDER.map(name => {
            const c = data?.checks[name];
            const summary = c ? rowSummary(name, c) : "…";
            const tone = c ? rowTone(name, c) : "muted";
            return (
              <li
                key={name}
                className="flex items-start gap-2 px-2.5 py-2 text-[0.75rem] leading-snug"
              >
                <span
                  className={cn(
                    "mt-1 size-1.5 shrink-0 rounded-full",
                    tone === "ok" && "bg-tertiary",
                    tone === "bad" && "bg-destructive",
                    tone === "muted" && "bg-muted-foreground/35"
                  )}
                  aria-hidden
                />
                <span className="min-w-0 flex-1">
                  <span className="font-medium text-foreground">{ROW_LABEL[name]}</span>
                  <span
                    className={cn(
                      "mt-0.5 block text-muted-foreground",
                      tone === "bad" && "text-destructive/90"
                    )}
                  >
                    {summary}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      </TooltipContent>
    </Tooltip>
  );
}
