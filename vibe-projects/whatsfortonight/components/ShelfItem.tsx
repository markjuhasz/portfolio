'use client';

import { ShelfItem as ShelfItemType } from '@/lib/types/database';
import { format } from 'date-fns';

interface ShelfItemProps {
  item: ShelfItemType;
  onDelete: (id: string) => void;
  onEdit: (item: ShelfItemType) => void;
}

const categoryColors: Record<ShelfItemType['category'], string> = {
  fridge: 'border-blue-300 bg-blue-50',
  essential: 'border-purple-300 bg-purple-50',
  spice: 'border-orange-300 bg-orange-50',
  other: 'border-gray-300 bg-gray-50',
};

const categoryLabels: Record<ShelfItemType['category'], string> = {
  fridge: 'Fridge',
  essential: 'Essential',
  spice: 'Spice',
  other: 'Other',
};

export default function ShelfItem({ item, onDelete, onEdit }: ShelfItemProps) {
  const isExpired = item.expires_at && new Date(item.expires_at) < new Date();
  const categoryColor = categoryColors[item.category] || categoryColors.other;

  return (
    <div
      className={`rounded-lg p-4 border-2 ${
        isExpired ? 'border-red-400 bg-red-50' : categoryColor
      }`}
    >
      <div className="flex justify-between items-start">
        <div className="flex-1">
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <h3 className="font-semibold text-gray-900">{item.item_name}</h3>
            <span className="px-2 py-0.5 text-xs font-semibold text-gray-700 bg-white rounded border border-gray-300">
              {categoryLabels[item.category]}
            </span>
            {item.expires_at && (
              <span className={`text-sm ${isExpired ? 'text-red-800 font-semibold' : 'text-gray-600'}`}>
                Expires: {format(new Date(item.expires_at), 'MMM d, yyyy')}
              </span>
            )}
          </div>
          <div className="text-sm text-gray-700">
            <span>
              {item.quantity} {item.unit || 'unit'}
            </span>
          </div>
          <div className="text-xs text-gray-600 mt-1">
            Added: {format(new Date(item.added_at), 'MMM d, yyyy')}
          </div>
        </div>
        <div className="ml-4 flex gap-2">
          <button
            onClick={() => onEdit(item)}
            className="text-blue-700 hover:text-blue-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-2 rounded px-2 py-1"
            aria-label={`Edit ${item.item_name}`}
          >
            Edit
          </button>
          <button
            onClick={() => onDelete(item.id)}
            className="text-red-700 hover:text-red-900 font-medium focus:outline-none focus:ring-2 focus:ring-red-600 focus:ring-offset-2 rounded px-2 py-1"
            aria-label={`Remove ${item.item_name} from shelf`}
          >
            Remove
          </button>
        </div>
      </div>
    </div>
  );
}

