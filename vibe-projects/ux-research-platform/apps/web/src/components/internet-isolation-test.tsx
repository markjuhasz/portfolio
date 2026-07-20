"use client";

import { useState } from "react";
import { Globe, Loader2, ShieldCheck, ShieldAlert } from "lucide-react";

import { Button } from "@web/components/ui/button";
import { cn } from "@web/lib/utils";

type Probe = {
  url: string;
  ok: boolean;
  status?: number;
  durationMs: number;
  error?: string;
};

type InternetTestResult = {
  isolated: boolean;
  reachable: boolean;
  checkedAt: string;
  totalDurationMs: number;
  timeoutMs: number;
  probes: Probe[];
};

type Phase = "idle" | "loading" | "done" | "error";

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

/**
 * Small panel that probes a few public endpoints from the SERVER (Next.js API
 * route runs in the same Node process, i.e. inside the web container in the
 * Docker stack). Use it to confirm an offline overlay (`internal: true`
 * network) is actually blocking egress.
 */
export function InternetIsolationTest() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [data, setData] = useState<InternetTestResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function runTest() {
    setPhase("loading");
    setErrorMsg(null);
    try {
      const res = await fetch("/api/v1/system/internet-test", {
        cache: "no-store"
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const json = (await res.json()) as InternetTestResult;
      setData(json);
      setPhase("done");
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Probe failed");
      setPhase("error");
    }
  }

  const headlineTone =
    phase === "done"
      ? data?.isolated
        ? "ok"
        : "warn"
      : phase === "error"
        ? "warn"
        : "muted";

  const headlineLabel =
    phase === "loading"
      ? "Probing public endpoints…"
      : phase === "done"
        ? data?.isolated
          ? "Container is isolated — no public internet egress detected"
          : "Public internet is reachable from this container"
        : phase === "error"
          ? "Could not run the test"
          : "Verify whether this container can reach the public internet";

  return (
    <section
      aria-labelledby="internet-isolation-heading"
      className="rounded-2xl bg-card/40 p-4 ring-1 ring-border/15"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span
            className={cn(
              "mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-full",
              headlineTone === "ok" && "bg-tertiary/15 text-tertiary",
              headlineTone === "warn" && "bg-destructive/12 text-destructive",
              headlineTone === "muted" && "bg-muted/45 text-muted-foreground"
            )}
            aria-hidden
          >
            {phase === "loading" ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : phase === "done" && data?.isolated ? (
              <ShieldCheck className="size-3.5" />
            ) : phase === "done" && !data?.isolated ? (
              <ShieldAlert className="size-3.5" />
            ) : (
              <Globe className="size-3.5" />
            )}
          </span>
          <div className="min-w-0 space-y-1">
            <h2
              id="internet-isolation-heading"
              className="text-sm font-medium text-foreground"
            >
              Internet access test
            </h2>
            <p
              className={cn(
                "text-xs",
                headlineTone === "ok" && "text-tertiary",
                headlineTone === "warn" && "text-destructive/95",
                headlineTone === "muted" && "text-muted-foreground"
              )}
            >
              {headlineLabel}
            </p>
            <p className="text-[11px] text-muted-foreground/85">
              Runs from the web server process, so it reflects what your Docker
              container can reach. Use it to verify the offline compose overlay
              (<code className="rounded bg-muted/40 px-1 py-px font-mono">
                docker-compose.local.offline.yml
              </code>
              ) is in effect.
            </p>
          </div>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => void runTest()}
          disabled={phase === "loading"}
          className="shrink-0 gap-1.5"
        >
          {phase === "loading" ? (
            <Loader2 className="size-3.5 animate-spin" data-icon="inline-start" />
          ) : (
            <Globe className="size-3.5" data-icon="inline-start" />
          )}
          {phase === "loading" ? "Testing…" : "Test internet access"}
        </Button>
      </div>

      {phase === "error" && errorMsg ? (
        <p
          role="alert"
          className="mt-3 rounded-md bg-destructive/12 px-3 py-2 text-xs text-destructive"
        >
          {errorMsg}
        </p>
      ) : null}

      {phase === "done" && data ? (
        <ul className="mt-3 grid gap-1.5 text-[11px] sm:grid-cols-2">
          {data.probes.map(probe => {
            const tone = probe.ok ? "warn" : "ok";
            return (
              <li
                key={probe.url}
                className={cn(
                  "flex items-start gap-2 rounded-md px-2.5 py-1.5",
                  tone === "ok"
                    ? "bg-tertiary/8 text-tertiary"
                    : "bg-destructive/10 text-destructive/95"
                )}
              >
                <span
                  className={cn(
                    "mt-1 size-1.5 shrink-0 rounded-full",
                    tone === "ok" ? "bg-tertiary" : "bg-destructive"
                  )}
                  aria-hidden
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">
                    {hostnameOf(probe.url)}
                  </span>
                  <span className="block text-muted-foreground">
                    {probe.ok
                      ? `reachable · HTTP ${probe.status ?? "?"} · ${probe.durationMs}ms`
                      : `blocked · ${probe.error ?? "no response"} · ${probe.durationMs}ms`}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
