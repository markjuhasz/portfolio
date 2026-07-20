'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import ShoppingListItem from '@/components/ShoppingListItem';
import IngredientInput from '@/components/IngredientInput';
import UnitInput from '@/components/UnitInput';
import type { ShoppingListItem as ShoppingListItemType } from '@/lib/types/database';

type ShoppingListHeaderRow = {
  id: string;
  name: string;
  kind: 'manual' | 'meal_plan';
  meal_plan_id: string | null;
};

/**
 * Saved shopping lists (manual + plan) — lives under /shopping/list only.
 */
export default function SavedShoppingListClient() {
  const [shoppingLists, setShoppingLists] = useState<ShoppingListHeaderRow[]>(
    []
  );
  const [shoppingList, setShoppingList] = useState<ShoppingListItemType[]>(
    []
  );
  const [shoppingView, setShoppingView] = useState<'all' | string>('all');
  const [showAddShoppingForm, setShowAddShoppingForm] = useState(false);
  const [shoppingFormData, setShoppingFormData] = useState({
    item_name: '',
    quantity: 1,
    unit: '',
  });
  const [shoppingQuantityInput, setShoppingQuantityInput] = useState('1');

  const loadShoppingList = useCallback(async () => {
    try {
      const res = await fetch('/api/shopping-list', { credentials: 'include' });
      if (!res.ok) {
        setShoppingLists([]);
        setShoppingList([]);
        return;
      }
      const data = await res.json();
      setShoppingLists((data.lists || []) as ShoppingListHeaderRow[]);
      setShoppingList((data.items || []) as ShoppingListItemType[]);
    } catch {
      setShoppingLists([]);
      setShoppingList([]);
    }
  }, []);

  useEffect(() => {
    void loadShoppingList();
  }, [loadShoppingList]);

  const displayedShoppingItems = useMemo(() => {
    if (shoppingView === 'all') return shoppingList;
    return shoppingList.filter((i) => i.list_id === shoppingView);
  }, [shoppingList, shoppingView]);

  const groupedDisplayedItems = useMemo(() => {
    const groups: Array<{ key: string; label: string; items: ShoppingListItemType[] }> = [];
    const byDay = new Map<string, ShoppingListItemType[]>();
    for (const item of displayedShoppingItems) {
      const d = new Date(item.added_at);
      const key = Number.isNaN(d.getTime()) ? 'unknown' : d.toISOString().slice(0, 10);
      const arr = byDay.get(key);
      if (arr) arr.push(item);
      else byDay.set(key, [item]);
    }
    for (const [key, items] of byDay.entries()) {
      const label =
        key === 'unknown'
          ? 'Unknown date'
          : new Date(`${key}T00:00:00`).toLocaleDateString(undefined, {
              month: 'short',
              day: 'numeric',
              year: 'numeric',
            });
      groups.push({ key, label, items });
    }
    groups.sort((a, b) => b.key.localeCompare(a.key));
    return groups;
  }, [displayedShoppingItems]);

  const totalPriceHuf = useMemo(() => {
    return displayedShoppingItems.reduce((sum, item) => {
      if (item.price_huf_snapshot == null) return sum;
      const price = Number(item.price_huf_snapshot);
      if (!Number.isFinite(price)) return sum;
      const packsRaw =
        item.packs_needed == null ? 1 : Number(item.packs_needed);
      const packs = Number.isFinite(packsRaw) && packsRaw > 0 ? packsRaw : 1;
      return sum + price * packs;
    }, 0);
  }, [displayedShoppingItems]);

  useEffect(() => {
    if (
      shoppingView !== 'all' &&
      !shoppingLists.some((l) => l.id === shoppingView)
    ) {
      setShoppingView('all');
    }
  }, [shoppingLists, shoppingView]);

  const handleAddShoppingItem = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const quantityValue =
        shoppingQuantityInput.trim() === '' ||
        isNaN(parseFloat(shoppingQuantityInput)) ||
        parseFloat(shoppingQuantityInput) <= 0
          ? 1
          : parseFloat(shoppingQuantityInput);

      const res = await fetch('/api/shopping-list', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          ...shoppingFormData,
          quantity: quantityValue,
          checked: false,
        }),
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || 'Failed to add shopping list item');
      }

      setShoppingFormData({ item_name: '', quantity: 1, unit: '' });
      setShoppingQuantityInput('1');
      setShowAddShoppingForm(false);
      await loadShoppingList();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed');
    }
  };

  const handleToggleShoppingItem = async (id: string, checked: boolean) => {
    const prev = shoppingList.find((i) => i.id === id);
    const res = await fetch(`/api/shopping-list/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ checked }),
    });
    if (!res.ok) return;

    // Mirror unchecked -> checked items into pantry. When product refs exist,
    // include them; otherwise fallback to custom label + qty + unit.
    if (checked && prev && !prev.checked) {
      try {
        const rawQuantity =
          typeof prev.quantity === 'number'
            ? prev.quantity
            : parseFloat(String(prev.quantity ?? '').trim());
        const safeQuantity =
          Number.isFinite(rawQuantity) && rawQuantity > 0 ? rawQuantity : 1;
        const basePayload = {
          custom_label: prev.item_name,
          quantity: safeQuantity,
          unit: prev.unit || '',
          location: 'pantry' as const,
        };
        const fullPayload = {
          ...basePayload,
          store_product_ean: prev.store_product_ean ?? null,
          store_product_store_id: prev.store_product_store_id ?? null,
          retailer_catalog_product_id: prev.retailer_catalog_product_id ?? null,
        };

        let pantryRes = await fetch('/api/pantry', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify(fullPayload),
        });

        // Some linked product refs can be rejected (e.g. non-food catalog kind).
        // Retry once with plain custom-label payload so checked items still sync.
        if (!pantryRes.ok) {
          pantryRes = await fetch('/api/pantry', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify(basePayload),
          });
        }
      } catch {
        // Non-fatal: pantry sync failure shouldn't block the check toggle.
      }
    }

    await loadShoppingList();
  };

  const handleDeleteShoppingItem = async (id: string) => {
    const res = await fetch(`/api/shopping-list/${id}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    if (!res.ok) return;
    await loadShoppingList();
  };

  const handleUpdateShoppingQuantity = async (id: string, quantity: number) => {
    if (!Number.isFinite(quantity) || quantity <= 0) return;
    const res = await fetch(`/api/shopping-list/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ quantity }),
    });
    if (!res.ok) return;
    await loadShoppingList();
  };

  const handleUpdateShoppingUnit = async (id: string, unit: string) => {
    const res = await fetch(`/api/shopping-list/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ unit }),
    });
    if (!res.ok) return;
    await loadShoppingList();
  };

  const purgeShoppingItems = async (scope: 'all' | 'checked_only') => {
    const listId = shoppingView === 'all' ? null : shoppingView;
    const res = await fetch('/api/shopping-list', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ scope, list_id: listId }),
    });
    if (!res.ok) return;
    await loadShoppingList();
  };

  return (
    <div className="max-w-4xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 mb-6">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-ink">
            Shopping list
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Compact shopping list with fast quantity and unit edits. Browse the chain
            catalog on the{' '}
            <Link href="/shopping/shop" className="text-botanical font-medium underline">
              Shop
            </Link>{' '}
            tab.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (!showAddShoppingForm) {
              setShoppingFormData({ item_name: '', quantity: 1, unit: '' });
              setShoppingQuantityInput('1');
            }
            setShowAddShoppingForm(!showAddShoppingForm);
          }}
          className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700 font-medium text-sm"
        >
          {showAddShoppingForm ? 'Cancel' : '+ Shopping item'}
        </button>
      </div>

      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <label htmlFor="shopping-view" className="text-sm font-medium text-gray-800">
          List
        </label>
        <select
          id="shopping-view"
          value={shoppingView}
          onChange={(e) => setShoppingView(e.target.value)}
          className="w-full sm:max-w-md rounded-lg border-2 border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-green-600"
        >
          <option value="all">
            Everything ({shoppingList.length}{' '}
            {shoppingList.length === 1 ? 'item' : 'items'})
          </option>
          {shoppingLists.map((list) => {
            const count = shoppingList.filter((i) => i.list_id === list.id).length;
            return (
              <option key={list.id} value={list.id}>
                {list.name} ({count})
              </option>
            );
          })}
        </select>
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => {
            const text =
              shoppingView === 'all'
                ? 'Remove all crossed-out items from every list?'
                : 'Remove all crossed-out items from this list?';
            if (!window.confirm(text)) return;
            void purgeShoppingItems('checked_only');
          }}
          className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900 hover:bg-amber-100"
        >
          Remove crossed out
        </button>
        <button
          type="button"
          onClick={() => {
            const text =
              shoppingView === 'all'
                ? 'Clear every shopping-list item from all lists?'
                : 'Clear every item from this list?';
            if (!window.confirm(text)) return;
            void purgeShoppingItems('all');
          }}
          className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm font-medium text-red-900 hover:bg-red-100"
        >
          Clear shopping list
        </button>
      </div>
      <p className="text-xs text-gray-600 mb-4">
        {shoppingView === 'all'
          ? 'All lines from your manual list and any planner-built lists.'
          : 'Only this list. Planner lists refresh when you build from the planner (they sync to this tab).'}
      </p>
      <div className="mb-4 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-700">
        <span className="font-medium text-gray-900">Total:</span>{' '}
        ~{Math.round(totalPriceHuf)} Ft
      </div>

      {showAddShoppingForm && (
        <form
          onSubmit={handleAddShoppingItem}
          className="bg-white rounded-xl border border-gray-200 p-6 mb-6 shadow-sm"
        >
          <h3 className="text-lg font-bold text-gray-900 mb-4">Add to shopping list</h3>
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="shopping_item_name" className="block text-sm font-medium text-gray-900 mb-1">
                  Item name *
                </label>
                <IngredientInput
                  id="shopping_item_name"
                  value={shoppingFormData.item_name}
                  onChange={(value) =>
                    setShoppingFormData({ ...shoppingFormData, item_name: value })
                  }
                  required
                />
              </div>
              <div>
                <label htmlFor="shopping_unit" className="block text-sm font-medium text-gray-900 mb-1">
                  Unit
                </label>
                <UnitInput
                  id="shopping_unit"
                  value={shoppingFormData.unit}
                  onChange={(value) =>
                    setShoppingFormData({ ...shoppingFormData, unit: value })
                  }
                />
              </div>
            </div>
            <div>
              <label htmlFor="shopping_qty" className="block text-sm font-medium text-gray-900 mb-1">
                Quantity
              </label>
              <input
                id="shopping_qty"
                type="text"
                inputMode="decimal"
                value={shoppingQuantityInput}
                onChange={(e) => {
                  const value = e.target.value;
                  if (value === '' || /^\d*\.?\d*$/.test(value)) {
                    setShoppingQuantityInput(value);
                    const numValue = value.trim() === '' ? 1 : parseFloat(value);
                    if (!isNaN(numValue) && numValue > 0) {
                      setShoppingFormData({ ...shoppingFormData, quantity: numValue });
                    }
                  }
                }}
                className="w-full border-2 border-gray-300 rounded-lg px-4 py-2.5 text-gray-900"
              />
            </div>
          </div>
          <button
            type="submit"
            className="mt-4 bg-green-600 text-white px-6 py-2 rounded-lg font-medium"
          >
            Add
          </button>
        </form>
      )}

      {displayedShoppingItems.length === 0 ? (
        <div className="bg-white rounded-xl p-8 text-center border border-gray-200 text-gray-700">
          {shoppingList.length === 0
            ? 'Shopping list is empty.'
            : 'No items in this view — pick another list above.'}
        </div>
      ) : (
        <div className="space-y-4">
          {groupedDisplayedItems.map((group) => (
            <section key={group.key} className="space-y-2">
              <div className="text-xs font-medium uppercase tracking-wide text-gray-500">
                {group.label}
              </div>
              <div className="space-y-2">
                {group.items.map((item) => (
                  <ShoppingListItem
                    key={item.id}
                    item={item}
                    onToggle={handleToggleShoppingItem}
                    onDelete={handleDeleteShoppingItem}
                    onUpdateQuantity={handleUpdateShoppingQuantity}
                    onUpdateUnit={handleUpdateShoppingUnit}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
