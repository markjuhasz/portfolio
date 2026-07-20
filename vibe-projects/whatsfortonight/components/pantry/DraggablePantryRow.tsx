'use client';

import { useDraggable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import PantryCard from '@/components/pantry/PantryCard';
import type { PantryItem } from '@/lib/types/database';

export const PANTRY_DRAG_ID_PREFIX = 'pantry-item:';

export function pantryDragId(itemId: string) {
  return `${PANTRY_DRAG_ID_PREFIX}${itemId}`;
}

export function parsePantryDragId(id: string): string | null {
  if (!id.startsWith(PANTRY_DRAG_ID_PREFIX)) return null;
  return id.slice(PANTRY_DRAG_ID_PREFIX.length);
}

interface DraggablePantryRowProps {
  item: PantryItem & Record<string, unknown>;
  onDelete: (id: string) => void;
  lowHealthFirst?: boolean;
}

export default function DraggablePantryRow({
  item,
  onDelete,
  lowHealthFirst,
}: DraggablePantryRowProps) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: pantryDragId(item.id),
    data: { type: 'pantry-item', item },
  });

  const style = transform
    ? { transform: CSS.Translate.toString(transform), zIndex: isDragging ? 50 : undefined }
    : undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={isDragging ? 'opacity-70' : undefined}
    >
      <PantryCard
        item={item}
        onDelete={onDelete}
        lowHealthFirst={lowHealthFirst}
        leadingSlot={
          <button
            type="button"
            className="shrink-0 flex w-8 items-center justify-center rounded-l-lg border-r border-gray-200 bg-gray-50 text-gray-500 hover:bg-gray-100 touch-none cursor-grab active:cursor-grabbing"
            aria-label="Drag to move between storage areas"
            {...listeners}
            {...attributes}
          >
            <span className="select-none text-lg leading-none text-gray-500" aria-hidden>
              ⋮
            </span>
          </button>
        }
      />
    </div>
  );
}
