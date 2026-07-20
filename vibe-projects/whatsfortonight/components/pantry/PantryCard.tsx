'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { differenceInCalendarDays, parseISO } from 'date-fns';
import { displayPantryName } from './display';
import { formatPantryLocation } from '@/lib/pantry/locations';
import type { PantryItem } from '@/lib/types/database';
import { effectiveNutriLetter } from '@/lib/pantry/effective-nutri-letter';

function nutriBadgeClass(letter: string): string {
  switch (letter) {
    case 'A':
      return 'bg-emerald-700 text-white';
    case 'B':
      return 'bg-lime-600 text-white';
    case 'C':
      return 'bg-amber-400 text-amber-950';
    case 'D':
      return 'bg-orange-600 text-white';
    case 'E':
      return 'bg-red-600 text-white';
    default:
      return 'bg-slate-800 text-white';
  }
}

function expiryStyle(bestBefore: string | null): {
  label: string;
  className: string;
} {
  if (!bestBefore) {
    return { label: '', className: '' };
  }
  const d = parseISO(bestBefore.slice(0, 10));
  const diff = differenceInCalendarDays(d, new Date());
  if (diff < 0) {
    return { label: `Exp ${Math.abs(diff)}d`, className: 'bg-red-600 text-white' };
  }
  if (diff < 3) {
    return { label: `${diff}d`, className: 'bg-red-500 text-white' };
  }
  if (diff < 7) {
    return { label: `${diff}d`, className: 'bg-amber-400 text-amber-950' };
  }
  return { label: `${diff}d`, className: 'bg-emerald-100 text-emerald-900' };
}

interface PantryCardProps {
  item: PantryItem & Record<string, unknown>;
  onDelete: (id: string) => void;
  lowHealthFirst?: boolean;
  /** Drag handle or similar, rendered before the main link (e.g. DnD grip). */
  leadingSlot?: ReactNode;
}

export default function PantryCard({
  item,
  onDelete,
  lowHealthFirst,
  leadingSlot,
}: PantryCardProps) {
  const name = displayPantryName(item);
  const exp = expiryStyle(item.best_before);
  const nutriLetter = effectiveNutriLetter(item);
  const lowScore = nutriLetter === 'D' || nutriLetter === 'E';

  const borderClass =
    lowHealthFirst && lowScore
      ? 'border-rose-400 ring-1 ring-rose-200'
      : 'border-gray-200';

  const href = `/fridge/${item.id}`;

  return (
    <div
      className={`flex items-stretch gap-0 rounded-lg border bg-white shadow-sm ${borderClass}`}
    >
      {leadingSlot}
      <Link
        href={href}
        className={`flex min-w-0 flex-1 items-center gap-2 px-2.5 py-2 text-left hover:bg-gray-50/80 transition-colors ${
          leadingSlot ? '' : 'rounded-l-lg'
        }`}
      >
        <div className="min-w-0 flex-1">
          <p className="font-medium text-gray-900 text-sm leading-tight truncate">{name}</p>
          <p className="text-[11px] text-gray-500 mt-0.5 tabular-nums">
            {item.quantity} {item.unit || ''}
            <span className="text-gray-400 mx-1">·</span>
            <span>{formatPantryLocation(item.location)}</span>
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {nutriLetter && (
            <span
              className={`text-[10px] font-bold px-1.5 py-0.5 rounded tabular-nums ${nutriBadgeClass(nutriLetter)}`}
              title={`Nutri-Score ${nutriLetter}`}
            >
              {nutriLetter}
            </span>
          )}
          {exp.label && (
            <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${exp.className}`}>
              {exp.label}
            </span>
          )}
          <span className="text-gray-400 text-xs" aria-hidden>
            →
          </span>
        </div>
      </Link>
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          if (confirm(`Remove ${name} from storage?`)) onDelete(item.id);
        }}
        className="shrink-0 px-2.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-r-lg text-lg leading-none"
        aria-label={`Remove ${name}`}
      >
        ×
      </button>
    </div>
  );
}
