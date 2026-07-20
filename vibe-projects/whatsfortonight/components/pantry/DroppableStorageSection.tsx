'use client';

import type { ReactNode } from 'react';
import { useDroppable } from '@dnd-kit/core';
import type { PantryLocation } from '@/lib/types/database';

export const PANTRY_DROP_PREFIX = 'pantry-drop:';

export function pantryDropId(loc: PantryLocation) {
  return `${PANTRY_DROP_PREFIX}${loc}`;
}

export function parsePantryDropId(id: string): PantryLocation | null {
  if (!id.startsWith(PANTRY_DROP_PREFIX)) return null;
  return id.slice(PANTRY_DROP_PREFIX.length) as PantryLocation;
}

export default function DroppableStorageSection({
  location,
  children,
  className = '',
}: {
  location: PantryLocation;
  children: ReactNode;
  className?: string;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: pantryDropId(location) });

  return (
    <div
      ref={setNodeRef}
      className={`rounded-xl transition-colors ${isOver ? 'bg-orange-50/90 ring-2 ring-orange-300 ring-offset-2' : ''} ${className}`}
    >
      {children}
    </div>
  );
}
