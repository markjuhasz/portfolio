'use client';

import { useEffect, useState } from 'react';
import { ShoppingListItem as ShoppingListItemType } from '@/lib/types/database';

interface ShoppingListItemProps {
  item: ShoppingListItemType;
  onToggle: (id: string, checked: boolean) => void;
  onDelete: (id: string) => void;
  onUpdateQuantity: (id: string, quantity: number) => void;
  onUpdateUnit: (id: string, unit: string) => void;
}

export default function ShoppingListItem({
  item,
  onToggle,
  onDelete,
  onUpdateQuantity,
  onUpdateUnit,
}: ShoppingListItemProps) {
  const [qtyInput, setQtyInput] = useState(String(item.quantity));
  const [unitInput, setUnitInput] = useState(item.unit || '');

  useEffect(() => {
    setQtyInput(String(item.quantity));
  }, [item.quantity]);
  useEffect(() => {
    setUnitInput(item.unit || '');
  }, [item.unit]);

  const parsedQty = Number(qtyInput.trim());
  const normalizedUnit = (() => {
    const u = (unitInput || '').trim().toLowerCase();
    if (!u) return 'item';
    if (['g', 'gram', 'grams', 'kg', 'dkg'].includes(u)) return 'g';
    if (['ml', 'l', 'dl', 'cl'].includes(u)) return 'ml';
    if (['pc', 'pcs', 'piece', 'pieces', 'item', 'items', 'db'].includes(u)) return 'piece';
    return u;
  })();

  useEffect(() => {
    if (!Number.isFinite(parsedQty) || parsedQty <= 0 || parsedQty === Number(item.quantity)) {
      return;
    }
    const timer = setTimeout(() => {
      onUpdateQuantity(item.id, parsedQty);
    }, 500);
    return () => clearTimeout(timer);
  }, [parsedQty, item.id, item.quantity, onUpdateQuantity]);

  useEffect(() => {
    const trimmed = unitInput.trim();
    const current = (item.unit || '').trim();
    if (trimmed === current) return;
    const timer = setTimeout(() => {
      onUpdateUnit(item.id, trimmed);
    }, 500);
    return () => clearTimeout(timer);
  }, [item.id, item.unit, onUpdateUnit, unitInput]);

  return (
    <div
      className={`bg-white rounded-lg px-3 py-2 border transition-colors ${
        item.checked ? 'border-green-300 bg-green-50 opacity-75' : 'border-gray-300'
      }`}
    >
      <div className="flex justify-between items-start">
        <div className="flex items-start gap-3 flex-1">
          <input
            type="checkbox"
            checked={item.checked}
            onChange={(e) => onToggle(item.id, e.target.checked)}
            className="mt-1 w-5 h-5 text-green-600 rounded focus:ring-green-500 cursor-pointer"
            aria-label={`Mark ${item.item_name} as ${item.checked ? 'unchecked' : 'checked'}`}
          />
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-1 flex-wrap">
              <h3
                className={`font-medium text-sm ${
                  item.checked ? 'text-gray-500 line-through' : 'text-gray-900'
                }`}
              >
                {item.item_name}
              </h3>
              {item.price_huf_snapshot != null ? (
                <span className="text-xs text-gray-600">
                  ~{Math.round(Number(item.price_huf_snapshot))} Ft
                  {item.packs_needed && Number(item.packs_needed) > 1
                    ? ` × ${item.packs_needed}`
                    : ''}
                </span>
              ) : null}
            </div>
            <div
              className={`text-sm ${
                item.checked ? 'text-gray-400 line-through' : 'text-gray-700'
              }`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onUpdateQuantity(item.id, Math.max(0.1, Number(item.quantity) - 1))}
                  className="h-7 w-7 rounded border border-gray-300 text-gray-700 hover:bg-gray-100"
                  aria-label={`Decrease quantity for ${item.item_name}`}
                >
                  -
                </button>
                <input
                  type="text"
                  inputMode="decimal"
                  value={qtyInput}
                  onChange={(e) => {
                    const value = e.target.value;
                    if (value === '' || /^\d*\.?\d*$/.test(value)) {
                      setQtyInput(value);
                    }
                  }}
                  className="h-7 w-16 rounded border border-gray-300 px-2 text-center"
                  aria-label={`Quantity for ${item.item_name}`}
                  onBlur={() => {
                    if (Number.isFinite(parsedQty) && parsedQty > 0 && parsedQty !== Number(item.quantity)) {
                      onUpdateQuantity(item.id, parsedQty);
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => onUpdateQuantity(item.id, Number(item.quantity) + 1)}
                  className="h-7 w-7 rounded border border-gray-300 text-gray-700 hover:bg-gray-100"
                  aria-label={`Increase quantity for ${item.item_name}`}
                >
                  +
                </button>
                <input
                  type="text"
                  value={unitInput}
                  onChange={(e) => setUnitInput(e.target.value)}
                  onBlur={() => {
                    const next = unitInput.trim();
                    if (next !== (item.unit || '').trim()) {
                      onUpdateUnit(item.id, next);
                    }
                  }}
                  className="h-7 w-20 rounded border border-gray-300 px-2 text-xs"
                  placeholder="unit"
                  aria-label={`Unit for ${item.item_name}`}
                />
                <span className="inline-flex h-6 items-center rounded-full border border-gray-200 bg-gray-100 px-2 text-[10px] font-medium uppercase tracking-wide text-gray-700">
                  {normalizedUnit}
                </span>
              </div>
            </div>
          </div>
        </div>
        <div className="ml-4 flex flex-col gap-2 items-end shrink-0">
          <button
            type="button"
            onClick={() => onDelete(item.id)}
            className="inline-flex h-8 w-8 items-center justify-center rounded text-red-700 hover:bg-red-50 hover:text-red-900 focus:outline-none focus:ring-2 focus:ring-red-600 focus:ring-offset-2"
            aria-label={`Remove ${item.item_name} from shopping list`}
            title="Remove item"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path
                d="M4 7H20M9 7V5C9 4.44772 9.44772 4 10 4H14C14.5523 4 15 4.44772 15 5V7M7 7L8 19C8.089 20.065 8.98 20.88 10.05 20.88H13.95C15.02 20.88 15.911 20.065 16 19L17 7M10 11V17M14 11V17"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}

