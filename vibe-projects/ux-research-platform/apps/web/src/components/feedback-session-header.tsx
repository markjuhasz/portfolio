"use client";

import { useState } from "react";
import type React from "react";

const EditIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className="text-muted-foreground hover:text-foreground"
  >
    <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
    <path d="m15 5 4 4" />
  </svg>
);

type Props = {
  feedbackItemId: string;
  spaceId: string;
  projectId: string;
  initialTitle: string | null;
  draftDisplayLabel: string;
  initialSummaryText: string | null;
  renameFeedbackItem: (formData: FormData) => Promise<void>;
  updateFeedbackSummary: (formData: FormData) => Promise<void>;
  isEditMode: boolean;
  onEditModeChange: (value: boolean) => void;
};

export function FeedbackSessionHeader({
  feedbackItemId,
  spaceId,
  projectId,
  initialTitle,
  draftDisplayLabel,
  initialSummaryText,
  renameFeedbackItem,
  updateFeedbackSummary,
  isEditMode,
  onEditModeChange
}: Props) {
  const [showSavedConfirmation, setShowSavedConfirmation] = useState(false);
  const [title, setTitle] = useState(initialTitle ?? "");
  const [summaryText, setSummaryText] = useState(initialSummaryText ?? "");

  const handleSave = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData();
    formData.set("feedbackItemId", feedbackItemId);
    formData.set("spaceId", spaceId);
    formData.set("projectId", projectId);
    formData.set("title", title.trim() || "");
    formData.set("summaryText", summaryText.trim() || "");
    await renameFeedbackItem(formData);
    await updateFeedbackSummary(formData);
    onEditModeChange(false);
    setShowSavedConfirmation(true);
    setTimeout(() => setShowSavedConfirmation(false), 3000);
  };

  const displayTitle = title.trim() || draftDisplayLabel;

  return (
    <header className="space-y-1">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {!isEditMode ? (
          <>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                  {displayTitle}
                </h1>
                <button
                  type="button"
                  onClick={() => onEditModeChange(true)}
                  className="rounded p-1 hover:bg-muted"
                  title="Edit title and summary"
                  aria-label="Edit title and summary"
                >
                  <EditIcon />
                </button>
              </div>
            </div>
            {showSavedConfirmation && (
              <p className="text-sm text-emerald-400">Edits have been saved.</p>
            )}
          </>
        ) : (
          <form
            id="feedback-edit-form"
            onSubmit={handleSave}
            className="flex w-full flex-col gap-3 md:flex-row md:items-start"
          >
            <div className="min-w-0 flex-1">
              <input
                type="text"
                value={title}
                onChange={e => setTitle(e.target.value)}
                placeholder={draftDisplayLabel}
                className="w-full max-w-md rounded border border-border/40 bg-card px-2 py-1.5 text-lg font-semibold text-foreground outline-none focus:border-border/60"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="submit"
                className="rounded bg-muted px-3 py-1.5 text-xs font-medium text-foreground hover:bg-card"
              >
                Save
              </button>
            </div>
          </form>
        )}
      </div>
      {isEditMode && (
        <form
          id="feedback-edit-form-summary"
          className="space-y-2"
          onSubmit={e => e.preventDefault()}
        >
          <textarea
            value={summaryText}
            onChange={e => setSummaryText(e.target.value)}
            placeholder="Edit or add a summary. Use “Generate summary” to create one from the feedback text."
            rows={4}
            className="w-full rounded border border-border/40 bg-card px-2 py-2 text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-border/60"
          />
        </form>
      )}
      {!isEditMode && (
        <div className="text-sm text-foreground">
          <span className="font-medium text-foreground">Summary</span>
          <div className="mt-1 rounded border border-border/40 bg-card/40 px-2 py-2 text-foreground/90">
            {summaryText
              ? summaryText
              : "No summary yet. Click the edit icon to add one, or run “Generate summary” from the feedback text panel."}
          </div>
        </div>
      )}
    </header>
  );
}
