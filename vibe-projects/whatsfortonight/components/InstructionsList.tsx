'use client';

import { useState, useEffect, useMemo, type ReactNode } from 'react';
import { InstructionStep, Ingredient } from '@/lib/types/recipe';
import { parseMeasurementSpans } from '@/lib/measurements';
import MeasurementBadge from '@/components/measurements/MeasurementBadge';
import { enrichInstructionTextWithIngredients } from '@/lib/recipes/enrich-instructions';

interface InstructionsListProps {
  instructions: InstructionStep[];
  recipeId: string;
  ingredients: Ingredient[];
  /** When true (default), bare ingredient names in steps get recipe quantities prepended. */
  injectIngredientQuantities?: boolean;
  canFetchFromSource?: boolean;
  isFetchingFromSource?: boolean;
  fetchFromSourceError?: string | null;
  onFetchFromSource?: () => void;
}

type MergedSpan =
  | {
      start: number;
      end: number;
      kind: 'measurement';
      quantity: number;
      unitRaw: string;
    }
  | { start: number; end: number; kind: 'ingredient'; text: string }
  | { start: number; end: number; kind: 'time'; text: string };

function mergeHighlightSpans(candidates: MergedSpan[]): MergedSpan[] {
  const pr: Record<MergedSpan['kind'], number> = {
    measurement: 3,
    time: 2,
    ingredient: 1,
  };
  const sorted = [...candidates].sort((a, b) => {
    if (pr[b.kind] !== pr[a.kind]) return pr[b.kind] - pr[a.kind];
    if (a.start !== b.start) return a.start - b.start;
    return b.end - b.start - (a.end - a.start);
  });

  const out: MergedSpan[] = [];
  for (const s of sorted) {
    const overlap = out.some(
      (o) => o.start < s.end && o.end > s.start
    );
    if (!overlap) out.push(s);
  }
  out.sort((a, b) => a.start - b.start);
  return out;
}

function renderHighlightedText(
  processedText: string,
  ingredientNames: string[]
): ReactNode {
  const highlights: MergedSpan[] = [];

  const measurements = parseMeasurementSpans(processedText);
  for (const m of measurements) {
    highlights.push({
      start: m.start,
      end: m.end,
      kind: 'measurement',
      quantity: m.quantity,
      unitRaw: m.unitRaw,
    });
  }

  if (ingredientNames.length > 0) {
    const ingredientPattern = ingredientNames
      .map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('|');
    const ingredientRegex = new RegExp(`\\b(${ingredientPattern})\\b`, 'gi');
    let match: RegExpExecArray | null;
    while ((match = ingredientRegex.exec(processedText)) !== null) {
      highlights.push({
        start: match.index,
        end: match.index + match[0].length,
        kind: 'ingredient',
        text: match[0],
      });
    }
  }

  const timePattern =
    /\b(\d+\s*(?:minute|minutes|min|hour|hours|hr|second|seconds|sec|secs)\w*)\b/gi;
  let timeMatch: RegExpExecArray | null;
  while ((timeMatch = timePattern.exec(processedText)) !== null) {
    highlights.push({
      start: timeMatch.index,
      end: timeMatch.index + timeMatch[0].length,
      kind: 'time',
      text: timeMatch[0],
    });
  }

  const merged = mergeHighlightSpans(highlights);
  const parts: ReactNode[] = [];
  let lastIndex = 0;

  merged.forEach((span) => {
    if (span.start > lastIndex) {
      parts.push(processedText.substring(lastIndex, span.start));
    }
    if (span.kind === 'measurement') {
      parts.push(
        <MeasurementBadge
          key={`m-${span.start}-${span.end}`}
          quantity={span.quantity}
          sourceUnit={span.unitRaw}
        />
      );
    } else if (span.kind === 'time') {
      parts.push(
        <strong key={`t-${span.start}`} className="font-semibold">
          {span.text}
        </strong>
      );
    } else {
      parts.push(
        <strong key={`i-${span.start}`} className="font-semibold">
          {span.text}
        </strong>
      );
    }
    lastIndex = span.end;
  });

  if (lastIndex < processedText.length) {
    parts.push(processedText.substring(lastIndex));
  }

  return parts.length > 0 ? <>{parts}</> : processedText;
}

function isSourceInstructionPlaceholder(text: string): boolean {
  const normalized = text.trim().toLowerCase();
  return (
    normalized.includes('follow the recipe instructions from the source') ||
    normalized.includes('follow the original recipe instructions from the source') ||
    normalized.includes('follow source url instructions')
  );
}

export default function InstructionsList({
  instructions,
  recipeId,
  ingredients,
  injectIngredientQuantities = true,
  canFetchFromSource = false,
  isFetchingFromSource = false,
  fetchFromSourceError = null,
  onFetchFromSource,
}: InstructionsListProps) {
  const [checkedSteps, setCheckedSteps] = useState<Set<number>>(new Set());

  const ingredientNames = useMemo(() => {
    const names = ingredients.map((ing) => ing.name).filter(Boolean);
    return names.sort((a, b) => b.length - a.length);
  }, [ingredients]);

  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- restore checked steps from localStorage */
    const stored = localStorage.getItem(`recipe-${recipeId}-checked`);
    if (stored) {
      try {
        const checked = JSON.parse(stored) as number[];
        setCheckedSteps(new Set(checked));
      } catch (error) {
        console.error('Error loading checked steps:', error);
      }
    }
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [recipeId]);

  const toggleStep = (stepNumber: number) => {
    const newChecked = new Set(checkedSteps);
    if (newChecked.has(stepNumber)) {
      newChecked.delete(stepNumber);
    } else {
      newChecked.add(stepNumber);
    }
    setCheckedSteps(newChecked);

    localStorage.setItem(
      `recipe-${recipeId}-checked`,
      JSON.stringify(Array.from(newChecked))
    );
  };

  if (instructions.length === 0) {
    return (
      <div className="rounded-2xl border border-border-subtle bg-white p-5">
        <p className="font-display text-lg font-semibold text-ink">
          No instructions saved yet
        </p>
        {canFetchFromSource && onFetchFromSource ? (
          <>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              Use Groq to read the original webpage, extract the cooking steps, and
              save them back into this recipe.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onFetchFromSource}
                disabled={isFetchingFromSource}
                className="rounded-lg bg-botanical px-4 py-2.5 text-sm font-semibold text-white hover:bg-botanical-hover disabled:opacity-60"
              >
                {isFetchingFromSource
                  ? 'Parsing source with Groq...'
                  : 'Parse source page with Groq'}
              </button>
              <span className="text-xs text-ink-muted">
                This updates the database recipe instructions.
              </span>
            </div>
          </>
        ) : (
          <p className="mt-2 text-sm leading-relaxed text-ink-muted">
            Add steps manually from edit mode, or use edit mode&apos;s Import from text
            panel to split pasted instructions into steps.
          </p>
        )}
        {fetchFromSourceError ? (
          <p className="mt-3 text-sm text-terracotta" role="alert">
            {fetchFromSourceError}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {instructions.map((instruction) => {
        const isChecked = checkedSteps.has(instruction.step);
        const isPlaceholder = isSourceInstructionPlaceholder(instruction.text);
        if (isPlaceholder && canFetchFromSource && onFetchFromSource) {
          return (
            <div
              key={instruction.step}
              className="rounded-2xl border border-border-subtle bg-white p-5"
            >
              <p className="font-display text-lg font-semibold text-ink">
                Instructions are only available on the source page
              </p>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                Use Groq to read the original webpage, extract the cooking steps, and save
                them back into this recipe.
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onFetchFromSource}
                  disabled={isFetchingFromSource}
                  className="rounded-lg bg-botanical px-4 py-2.5 text-sm font-semibold text-white hover:bg-botanical-hover disabled:opacity-60"
                >
                  {isFetchingFromSource
                    ? 'Parsing source with Groq...'
                    : 'Parse source page with Groq'}
                </button>
                <span className="text-xs text-ink-muted">
                  This updates the database recipe instructions.
                </span>
              </div>
              {fetchFromSourceError ? (
                <p className="mt-3 text-sm text-terracotta" role="alert">
                  {fetchFromSourceError}
                </p>
              ) : null}
            </div>
          );
        }
        return (
          <div
            key={instruction.step}
            className={`flex gap-4 p-4 rounded-lg border-2 transition-colors ${
              isChecked
                ? 'bg-green-50 border-green-200'
                : 'bg-white border-gray-200 hover:border-gray-300'
            }`}
          >
            <div className="flex-shrink-0">
              <div className="w-8 h-8 rounded-full bg-blue-500 text-white flex items-center justify-center font-semibold">
                {instruction.step}
              </div>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-gray-900 leading-relaxed break-words">
                {renderHighlightedText(
                  injectIngredientQuantities
                    ? enrichInstructionTextWithIngredients(
                        instruction.text,
                        ingredients
                      )
                    : instruction.text,
                  ingredientNames
                )}
              </p>
              {instruction.duration && (
                <p className="text-sm text-gray-500 mt-2">
                  ⏱️ {instruction.duration} minutes
                </p>
              )}
            </div>
            <div className="flex-shrink-0">
              <input
                type="checkbox"
                checked={isChecked}
                onChange={() => toggleStep(instruction.step)}
                className="w-6 h-6 text-green-600 rounded focus:ring-green-500 cursor-pointer"
                aria-label={`Mark step ${instruction.step} as complete`}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
