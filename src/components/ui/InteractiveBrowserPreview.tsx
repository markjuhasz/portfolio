"use client";

import { useCallback, useState } from "react";
import { PreviewFullscreenModal } from "@/components/ui/PreviewFullscreenModal";

const IFRAME_SANDBOX =
  "allow-scripts allow-same-origin allow-forms allow-popups";

type PreviewStatus = "ready" | "coming-soon";

type LoadState = "idle" | "loading" | "ready" | "error";

type Props = {
  demoPath?: string;
  status?: PreviewStatus;
  posterSrc: string;
  title: string;
  alt?: string;
};

function ExpandIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 14 14"
      fill="none"
      aria-hidden
      className="opacity-80"
    >
      <path
        d="M1 5V1h4M9 1h4v4M13 9v4H9M5 13H1V9"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function InteractiveBrowserPreview({
  demoPath,
  status = "coming-soon",
  posterSrc,
  title,
  alt,
}: Props) {
  const [loadState, setLoadState] = useState<LoadState>("idle");
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [posterError, setPosterError] = useState(false);

  const canLoad = status === "ready" && Boolean(demoPath);
  const showIframe = loadState === "loading" || loadState === "ready";
  const posterVisible =
    (loadState === "idle" || loadState === "loading" || loadState === "error") &&
    !posterError;
  const posterFading = loadState === "ready";

  const handleLoadClick = useCallback(() => {
    if (!canLoad || !demoPath) return;
    setLoadState("loading");
  }, [canLoad, demoPath]);

  const handleIframeLoad = useCallback(() => {
    setLoadState("ready");
  }, []);

  const handleIframeError = useCallback(() => {
    setLoadState("error");
  }, []);

  const posterAlt = alt ?? `${title} preview`;

  return (
    <>
      <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] shadow-[0_1px_0_rgba(255,255,255,0.06)_inset]">
        <div className="flex items-center gap-2 border-b border-[var(--border)] bg-[#1f1f1f] px-4 py-3">
          <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" aria-hidden />
          <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" aria-hidden />
          <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" aria-hidden />
          <span className="ml-2 min-w-0 flex-1 truncate rounded-md border border-[var(--border)] bg-[#141414] px-3 py-1.5 text-xs text-[var(--text-subtle)]">
            {title}
          </span>
          {loadState === "ready" && demoPath ? (
            <button
              type="button"
              onClick={() => setFullscreenOpen(true)}
              className="flex shrink-0 items-center gap-1.5 rounded-md border border-[var(--border)] bg-[#141414] px-2.5 py-1.5 text-xs text-[var(--text-subtle)] hover:bg-[#262626] hover:text-[var(--text)]"
              aria-label="Expand preview to fullscreen"
            >
              <ExpandIcon />
              <span className="hidden sm:inline">Expand</span>
            </button>
          ) : null}
        </div>

        <div className="relative aspect-[16/10] bg-[#262626]">
          {posterVisible ? (
            // eslint-disable-next-line @next/next/no-img-element -- SVG posters from /previews/
            <img
              src={posterSrc}
              alt={posterAlt}
              className={`absolute inset-0 h-full w-full object-cover object-top transition-opacity duration-700 ease-out ${
                posterFading ? "opacity-0" : "opacity-100"
              }`}
              onError={() => setPosterError(true)}
            />
          ) : posterError ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center">
              <span className="font-mono text-xs font-medium uppercase tracking-wider text-[var(--text)]">
                Preview
              </span>
              <span className="text-sm text-[var(--text-subtle)]">{posterAlt}</span>
            </div>
          ) : null}

          {showIframe && demoPath ? (
            <>
              {loadState === "loading" ? (
                <div className="absolute inset-0 z-10 flex items-end justify-center bg-gradient-to-t from-[#141414]/80 via-transparent to-transparent pb-8">
                  <span className="font-mono text-xs text-[var(--text-subtle)]">
                    Loading preview…
                  </span>
                </div>
              ) : null}
              <iframe
                src={demoPath}
                title={`${title} interactive preview`}
                className={`absolute inset-0 h-full w-full border-0 bg-[#141414] transition-opacity duration-700 ease-out ${
                  loadState === "ready" ? "opacity-100" : "opacity-0"
                }`}
                sandbox={IFRAME_SANDBOX}
                onLoad={handleIframeLoad}
                onError={handleIframeError}
              />
            </>
          ) : null}

          {loadState === "error" && demoPath ? (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-[#262626]/95 px-6 text-center">
              <span className="text-sm text-[var(--text-subtle)]">
                Preview failed to load.
              </span>
              <a
                href={demoPath}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm font-medium text-[var(--text)] underline decoration-[var(--border)] underline-offset-4 hover:decoration-[var(--text)]"
              >
                Open in new tab
              </a>
            </div>
          ) : null}

          {loadState === "idle" ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-gradient-to-t from-black/35 via-black/10 to-transparent px-6">
              {status === "coming-soon" ? (
                <span className="rounded-full border border-[var(--border)] bg-[#141414]/85 px-4 py-2 font-mono text-xs uppercase tracking-wider text-[var(--text-subtle)] backdrop-blur-sm">
                  Preview coming soon
                </span>
              ) : (
                <button
                  type="button"
                  onClick={handleLoadClick}
                  className="rounded-full border border-[var(--border)] bg-[#141414]/90 px-5 py-2.5 text-sm font-medium text-[var(--text)] shadow-lg backdrop-blur-sm transition hover:bg-[#262626]/95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-vibe)]"
                >
                  Load preview
                </button>
              )}
            </div>
          ) : null}
        </div>
      </div>

      {demoPath ? (
        <PreviewFullscreenModal
          open={fullscreenOpen}
          onClose={() => setFullscreenOpen(false)}
          demoPath={demoPath}
          title={title}
        />
      ) : null}
    </>
  );
}
