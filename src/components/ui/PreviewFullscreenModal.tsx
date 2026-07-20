"use client";

import { useEffect, useRef } from "react";

const IFRAME_SANDBOX =
  "allow-scripts allow-same-origin allow-forms allow-popups";

type Props = {
  open: boolean;
  onClose: () => void;
  demoPath: string;
  title: string;
};

export function PreviewFullscreenModal({
  open,
  onClose,
  demoPath,
  title,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
      document.body.style.overflow = "hidden";
    } else if (!open && dialog.open) {
      dialog.close();
      document.body.style.overflow = "";
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      document.body.style.overflow = "";
      onClose();
    };

    dialog.addEventListener("close", handleClose);
    return () => {
      dialog.removeEventListener("close", handleClose);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  return (
    <dialog
      ref={dialogRef}
      className="preview-modal m-0 h-dvh max-h-dvh w-dvw max-w-dvw border-0 bg-transparent p-0 backdrop:bg-black/80"
      aria-label={`${title} preview`}
    >
      <div className="flex h-full flex-col p-4 sm:p-6">
        <div className="mx-auto flex h-full w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] shadow-2xl">
          <div className="flex shrink-0 items-center gap-2 border-b border-[var(--border)] bg-[#1f1f1f] px-4 py-3">
            <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" aria-hidden />
            <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" aria-hidden />
            <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" aria-hidden />
            <span className="ml-2 min-w-0 flex-1 truncate rounded-md border border-[var(--border)] bg-[#141414] px-3 py-1.5 text-xs text-[var(--text-subtle)]">
              {title}
            </span>
            <a
              href={demoPath}
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0 rounded-md px-2 py-1 text-xs text-[var(--text-subtle)] underline decoration-[var(--border)] underline-offset-2 hover:text-[var(--text)] hover:decoration-[var(--text)]"
            >
              Open in new tab
            </a>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="shrink-0 rounded-md border border-[var(--border)] bg-[#141414] px-3 py-1.5 text-xs text-[var(--text)] hover:bg-[#262626]"
              aria-label="Close preview"
            >
              Close
            </button>
          </div>
          <div className="relative min-h-0 flex-1 bg-[#262626]">
            {open ? (
              <iframe
                src={demoPath}
                title={`${title} interactive preview`}
                className="absolute inset-0 h-full w-full border-0 bg-[#141414]"
                sandbox={IFRAME_SANDBOX}
              />
            ) : null}
          </div>
        </div>
      </div>
    </dialog>
  );
}
