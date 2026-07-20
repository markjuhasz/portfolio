'use client';

import { Essential } from '@/lib/types/database';
import { format } from 'date-fns';

interface EssentialItemProps {
  item: Essential;
  onDelete: (id: string) => void;
}

export default function EssentialItem({ item, onDelete }: EssentialItemProps) {
  return (
    <div className="bg-white rounded-lg p-4 border-2 border-gray-300">
      <div className="flex justify-between items-start">
        <div className="flex-1">
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <h3 className="font-semibold text-gray-900">{item.item_name}</h3>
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
        <button
          onClick={() => onDelete(item.id)}
          className="ml-4 text-red-700 hover:text-red-900 font-medium focus:outline-none focus:ring-2 focus:ring-red-600 focus:ring-offset-2 rounded px-2 py-1"
          aria-label={`Remove ${item.item_name} from essentials`}
        >
          Remove
        </button>
      </div>
    </div>
  );
}

