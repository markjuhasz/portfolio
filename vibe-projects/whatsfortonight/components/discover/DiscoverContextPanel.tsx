'use client';

import Link from 'next/link';
import { useMemo, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { INGREDIENTS } from '@/lib/data/ingredients';
import type { DiscoverDietKey } from '@/lib/discover/types';

export const DISCOVER_PREP_OPTIONS: { label: string; value: string }[] = [
  { label: 'Any time', value: '' },
  { label: 'Under 15 min', value: '15' },
  { label: 'Under 30 min', value: '30' },
  { label: 'Under 45 min', value: '45' },
  { label: 'Under 60 min', value: '60' },
  { label: 'Under 90 min', value: '90' },
];

export const DISCOVER_DIET_OPTIONS: { label: string; value: string }[] = [
  { label: 'Any ranking', value: '' },
  { label: 'High protein', value: 'high-protein' },
  { label: 'Balanced', value: 'balanced' },
  { label: 'Low carb', value: 'low-carb' },
  { label: 'Low fat', value: 'low-fat' },
];

export const DISCOVER_MEAL_TYPE_OPTIONS = [
  { label: 'Any meal', value: '' },
  { label: 'Breakfast', value: 'breakfast' },
  { label: 'Dinner', value: 'dinner' },
  { label: 'Lunch', value: 'lunch' },
  { label: 'Soup', value: 'soup' },
  { label: 'Salad', value: 'salad' },
  { label: 'Pasta', value: 'pasta' },
];

export const DISCOVER_DIFFICULTY_OPTIONS = [
  { label: 'Any difficulty', value: '' },
  { label: 'Easy', value: 'easy' },
  { label: 'Medium', value: 'medium' },
  { label: 'Hard', value: 'hard' },
];

export const DISCOVER_PANTRY_OPTIONS = [
  { label: 'Any pantry match', value: '' },
  { label: 'At least 40%', value: '0.4' },
  { label: 'At least 60%', value: '0.6' },
  { label: 'At least 80%', value: '0.8' },
];

export const DISCOVER_STORE_OPTIONS = [
  { label: 'Any store fit', value: '' },
  { label: 'At least 60%', value: '0.6' },
  { label: 'At least 80%', value: '0.8' },
  { label: 'Everything easy to source', value: '0.98' },
];

export const DISCOVER_SOURCE_OPTIONS = [
  { label: 'BBC Goodfood', value: 'bbc-goodfood' },
  { label: 'Epicurious', value: 'epicurious-13k' },
  { label: 'Street Kitchen', value: 'streetkitchen' },
  // Keep wider-scope logic in backend for future use; hide in current UI.
  // { label: 'Include Wider Database (slower)', value: 'all' },
];

export const DISCOVER_CUISINE_OPTIONS = [
  { label: 'Italian', value: 'italian' },
  { label: 'Mexican', value: 'mexican' },
  { label: 'Indian', value: 'indian' },
  { label: 'Chinese', value: 'chinese' },
  { label: 'Thai', value: 'thai' },
  { label: 'Japanese', value: 'japanese' },
  { label: 'Mediterranean', value: 'mediterranean' },
  { label: 'American', value: 'american' },
  { label: 'French', value: 'french' },
  { label: 'Middle Eastern', value: 'middle eastern' },
  { label: 'Hungarian', value: 'hungarian' },
  { label: 'Korean', value: 'korean' },
];

export const DISCOVER_DIETARY_OPTIONS: Array<{
  key: DiscoverDietKey;
  label: string;
}> = [
  { key: 'vegetarian', label: 'Vegetarian' },
  { key: 'vegan', label: 'Vegan' },
  { key: 'dairy_free', label: 'Dairy-free' },
  { key: 'gluten_free', label: 'Gluten-free' },
  { key: 'nut_free', label: 'Nut-free' },
  { key: 'egg_free', label: 'Egg-free' },
  { key: 'soy_free', label: 'Soy-free' },
  { key: 'pescatarian', label: 'Pescatarian' },
];

export type DiscoverFilterDraft = {
  source: string;
  cuisine: string;
  includeIngredients: string;
  excludeIngredients: string;
  diet: string;
  maxPrepTime: string;
  difficulty: string;
  mealType: string;
  maxCalories: string;
  minProtein: string;
  minPantryCoverage: string;
  storeMatchOnly: boolean;
  storeMatchMin: string;
  highProtein: boolean;
  lowerSugar: boolean;
  healthierFirst: boolean;
  dietary: Partial<Record<DiscoverDietKey, boolean>>;
};

type DiscoverContextPanelProps = {
  isSearchMode: boolean;
  searchFieldRef: RefObject<HTMLInputElement | null>;
  browseLimit: number;
  onBrowseLimitChange: (n: number) => void;
  draft: DiscoverFilterDraft;
  onDraftChange: (patch: Partial<DiscoverFilterDraft>) => void;
  onDietaryToggle: (key: DiscoverDietKey) => void;
  onApplyFilters: () => void;
  onResetAll: () => void;
  searchInput: string;
  onSearchInput: (v: string) => void;
  isSearching: boolean;
  onSearchSubmit: (e: React.FormEvent) => void;
  onClearSearch: () => void;
  persistentDietaryChips: string[];
};

function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-border-subtle bg-white p-4 space-y-4">
      <h4 className="font-display text-sm font-semibold text-ink">{title}</h4>
      {children}
    </section>
  );
}

function Toggle({
  checked,
  label,
  onClick,
}: {
  checked: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full border px-3 py-1.5 text-sm transition-colors ${
        checked
          ? 'border-botanical bg-soft-blue/70 text-ink'
          : 'border-border-subtle text-ink-muted hover:bg-black/[0.04]'
      }`}
    >
      {label}
    </button>
  );
}

function parseCsvList(value: string): string[] {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function normalizeIngredient(value: string): string {
  return value.trim().toLowerCase();
}

export default function DiscoverContextPanel({
  isSearchMode,
  searchFieldRef,
  browseLimit,
  onBrowseLimitChange,
  draft,
  onDraftChange,
  onDietaryToggle,
  onApplyFilters,
  onResetAll,
  searchInput,
  onSearchInput,
  isSearching,
  onSearchSubmit,
  onClearSearch,
  persistentDietaryChips,
}: DiscoverContextPanelProps) {
  const [includeQuery, setIncludeQuery] = useState('');
  const [excludeQuery, setExcludeQuery] = useState('');
  const includeIngredients = useMemo(() => parseCsvList(draft.includeIngredients), [draft.includeIngredients]);
  const excludeIngredients = useMemo(() => parseCsvList(draft.excludeIngredients), [draft.excludeIngredients]);
  const selectedIncludeKeys = useMemo(
    () => new Set(includeIngredients.map((item) => normalizeIngredient(item))),
    [includeIngredients]
  );
  const selectedExcludeKeys = useMemo(
    () => new Set(excludeIngredients.map((item) => normalizeIngredient(item))),
    [excludeIngredients]
  );

  const includeSuggestions = useMemo(() => {
    const query = includeQuery.trim().toLowerCase();
    if (!query) return [];
    return INGREDIENTS.filter((ingredient) => ingredient.toLowerCase().includes(query))
      .filter((ingredient) => !selectedIncludeKeys.has(ingredient.toLowerCase()))
      .slice(0, 8);
  }, [includeQuery, selectedIncludeKeys]);

  const excludeSuggestions = useMemo(() => {
    const query = excludeQuery.trim().toLowerCase();
    if (!query) return [];
    return INGREDIENTS.filter((ingredient) => ingredient.toLowerCase().includes(query))
      .filter((ingredient) => !selectedExcludeKeys.has(ingredient.toLowerCase()))
      .slice(0, 8);
  }, [excludeQuery, selectedExcludeKeys]);

  const updateIngredientList = (type: 'include' | 'exclude', items: string[]) => {
    const deduped = Array.from(new Set(items.map((item) => item.trim()).filter(Boolean)));
    if (type === 'include') {
      onDraftChange({ includeIngredients: deduped.join(', ') });
      return;
    }
    onDraftChange({ excludeIngredients: deduped.join(', ') });
  };

  const addIngredient = (type: 'include' | 'exclude', value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    if (type === 'include') {
      if (selectedIncludeKeys.has(normalizeIngredient(trimmed))) return;
      updateIngredientList('include', [...includeIngredients, trimmed]);
      setIncludeQuery('');
      return;
    }
    if (selectedExcludeKeys.has(normalizeIngredient(trimmed))) return;
    updateIngredientList('exclude', [...excludeIngredients, trimmed]);
    setExcludeQuery('');
  };

  const removeIngredient = (type: 'include' | 'exclude', value: string) => {
    const normalized = normalizeIngredient(value);
    if (type === 'include') {
      updateIngredientList(
        'include',
        includeIngredients.filter((item) => normalizeIngredient(item) !== normalized)
      );
      return;
    }
    updateIngredientList(
      'exclude',
      excludeIngredients.filter((item) => normalizeIngredient(item) !== normalized)
    );
  };

  const onIngredientKeyDown = (type: 'include' | 'exclude', event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter' && event.key !== ',') return;
    event.preventDefault();
    const raw = type === 'include' ? includeQuery : excludeQuery;
    const query = raw.trim();
    if (!query) return;
    const suggestions = type === 'include' ? includeSuggestions : excludeSuggestions;
    const bestMatch =
      suggestions.find((item) => item.toLowerCase() === query.toLowerCase()) ?? suggestions[0] ?? query;
    addIngredient(type, bestMatch);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto">
      <div>
        <h3 className="font-display text-base font-semibold text-ink">Advanced filters</h3>
        <p className="mt-1 text-sm leading-relaxed text-ink-muted">
          Refine a curated set of options without turning Discovery into a giant database.
        </p>
      </div>

      <Section title="Recipe source">
        <div className="flex flex-wrap gap-2">
          {DISCOVER_SOURCE_OPTIONS.map((option) => (
            <Toggle
              key={option.value}
              checked={parseCsvList(draft.source).includes(option.value)}
              label={option.label}
              onClick={() => {
                const selected = new Set(parseCsvList(draft.source));
                if (selected.has(option.value)) selected.delete(option.value);
                else selected.add(option.value);
                if (selected.size === 0) selected.add('bbc-goodfood');
                onDraftChange({ source: Array.from(selected).join(',') });
              }}
            />
          ))}
        </div>
        <p className="text-xs leading-relaxed text-ink-muted">
          Choose one or both sources. Wider-database scope remains available in backend for later.
        </p>
      </Section>

      <Section title="Search">
        <form onSubmit={onSearchSubmit} className="space-y-3">
          <input
            ref={searchFieldRef}
            type="text"
            id="recipe-search"
            value={searchInput}
            onChange={(e) => onSearchInput(e.target.value)}
            placeholder="Search by name, ingredient, or cuisine..."
            aria-label="Search recipes"
            className="w-full rounded-lg border border-border-subtle bg-white px-4 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-botanical"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={isSearching}
              className="rounded-lg bg-botanical px-4 py-2 text-sm font-medium text-white hover:bg-botanical-hover disabled:opacity-50"
            >
              {isSearching ? 'Searching...' : 'Search'}
            </button>
            {searchInput.trim() ? (
              <button
                type="button"
                onClick={onClearSearch}
                className="rounded-lg border border-border-subtle px-4 py-2 text-sm font-medium text-ink hover:bg-black/[0.04]"
              >
                Clear search
              </button>
            ) : null}
          </div>
        </form>
      </Section>

      {persistentDietaryChips.length > 0 ? (
        <Section title="Your defaults">
          <div className="flex flex-wrap gap-2">
            {persistentDietaryChips.map((chip) => (
              <span
                key={chip}
                className="rounded-full border border-border-subtle bg-paper px-3 py-1.5 text-xs font-medium text-ink-muted"
              >
                {chip}
              </span>
            ))}
          </div>
          <Link href="/settings" className="text-sm font-medium text-botanical hover:underline">
            Edit in Settings
          </Link>
        </Section>
      ) : null}

      <Section title="Diet & Allergens">
        <div className="flex flex-wrap gap-2">
          {DISCOVER_DIETARY_OPTIONS.map((option) => (
            <Toggle
              key={option.key}
              checked={Boolean(draft.dietary[option.key])}
              label={option.label}
              onClick={() => onDietaryToggle(option.key)}
            />
          ))}
        </div>
      </Section>

      <Section title="Health & Nutrition">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="disc-filter-diet" className="mb-1 block text-xs font-medium text-ink-muted">
              Ranking lens
            </label>
            <select
              id="disc-filter-diet"
              value={draft.diet}
              onChange={(e) => onDraftChange({ diet: e.target.value })}
              className="w-full rounded-lg border border-border-subtle bg-white px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-botanical"
            >
              {DISCOVER_DIET_OPTIONS.map((option) => (
                <option key={option.value || 'any'} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="disc-filter-calories" className="mb-1 block text-xs font-medium text-ink-muted">
              Under kcal
            </label>
            <input
              id="disc-filter-calories"
              value={draft.maxCalories}
              onChange={(e) => onDraftChange({ maxCalories: e.target.value })}
              placeholder="e.g. 550"
              className="w-full rounded-lg border border-border-subtle bg-white px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-botanical"
            />
          </div>
          <div>
            <label htmlFor="disc-filter-protein" className="mb-1 block text-xs font-medium text-ink-muted">
              Min protein (g)
            </label>
            <input
              id="disc-filter-protein"
              value={draft.minProtein}
              onChange={(e) => onDraftChange({ minProtein: e.target.value })}
              placeholder="e.g. 25"
              className="w-full rounded-lg border border-border-subtle bg-white px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-botanical"
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Toggle
            checked={draft.highProtein}
            label="High protein"
            onClick={() => onDraftChange({ highProtein: !draft.highProtein })}
          />
          <Toggle
            checked={draft.lowerSugar}
            label="Lower sugar"
            onClick={() => onDraftChange({ lowerSugar: !draft.lowerSugar })}
          />
          <Toggle
            checked={draft.healthierFirst}
            label="Healthier options first"
            onClick={() => onDraftChange({ healthierFirst: !draft.healthierFirst })}
          />
        </div>
      </Section>

      <Section title="Pantry & Shopping">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="disc-filter-pantry" className="mb-1 block text-xs font-medium text-ink-muted">
              Pantry threshold
            </label>
            <select
              id="disc-filter-pantry"
              value={draft.minPantryCoverage}
              onChange={(e) => onDraftChange({ minPantryCoverage: e.target.value })}
              className="w-full rounded-lg border border-border-subtle bg-white px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-botanical"
            >
              {DISCOVER_PANTRY_OPTIONS.map((option) => (
                <option key={option.value || 'any'} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="disc-filter-store" className="mb-1 block text-xs font-medium text-ink-muted">
              Store fit
            </label>
            <select
              id="disc-filter-store"
              value={draft.storeMatchMin}
              onChange={(e) => onDraftChange({ storeMatchMin: e.target.value })}
              className="w-full rounded-lg border border-border-subtle bg-white px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-botanical"
            >
              {DISCOVER_STORE_OPTIONS.map((option) => (
                <option key={option.value || 'any'} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Toggle
            checked={draft.storeMatchOnly}
            label="Everything available in your store"
            onClick={() => onDraftChange({ storeMatchOnly: !draft.storeMatchOnly })}
          />
        </div>
      </Section>

      <Section title="Time & Effort">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="disc-filter-prep" className="mb-1 block text-xs font-medium text-ink-muted">
              Under X minutes
            </label>
            <select
              id="disc-filter-prep"
              value={draft.maxPrepTime}
              onChange={(e) => onDraftChange({ maxPrepTime: e.target.value })}
              className="w-full rounded-lg border border-border-subtle bg-white px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-botanical"
            >
              {DISCOVER_PREP_OPTIONS.map((option) => (
                <option key={option.value || 'any'} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="disc-filter-difficulty" className="mb-1 block text-xs font-medium text-ink-muted">
              Difficulty
            </label>
            <select
              id="disc-filter-difficulty"
              value={draft.difficulty}
              onChange={(e) => onDraftChange({ difficulty: e.target.value })}
              className="w-full rounded-lg border border-border-subtle bg-white px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-botanical"
            >
              {DISCOVER_DIFFICULTY_OPTIONS.map((option) => (
                <option key={option.value || 'any'} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          {!isSearchMode ? (
            <div>
              <label htmlFor="disc-browse-limit" className="mb-1 block text-xs font-medium text-ink-muted">
                Batch size
              </label>
              <select
                id="disc-browse-limit"
                value={String(browseLimit)}
                onChange={(e) => onBrowseLimitChange(Number(e.target.value))}
                className="w-full rounded-lg border border-border-subtle bg-white px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-botanical"
              >
                <option value="12">12</option>
                <option value="24">24</option>
                <option value="36">36</option>
                <option value="48">48</option>
              </select>
            </div>
          ) : null}
        </div>
      </Section>

      <Section title="Taste & Cuisine">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="disc-filter-cuisine" className="mb-1 block text-xs font-medium text-ink-muted">
              Cuisine
            </label>
            <select
              id="disc-filter-cuisine"
              value={draft.cuisine}
              onChange={(e) => onDraftChange({ cuisine: e.target.value })}
              className="w-full rounded-lg border border-border-subtle bg-white px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-botanical"
            >
              <option value="">Any cuisine</option>
              {DISCOVER_CUISINE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="disc-filter-mealtype" className="mb-1 block text-xs font-medium text-ink-muted">
              Meal type
            </label>
            <select
              id="disc-filter-mealtype"
              value={draft.mealType}
              onChange={(e) => onDraftChange({ mealType: e.target.value })}
              className="w-full rounded-lg border border-border-subtle bg-white px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-botanical"
            >
              {DISCOVER_MEAL_TYPE_OPTIONS.map((option) => (
                <option key={option.value || 'any'} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>

      </Section>

      <Section title="Ingredients">
        <div className="space-y-4">
          <div>
            <label
              htmlFor="disc-filter-include-ingredients"
              className="mb-1 block text-xs font-medium text-ink-muted"
            >
              Must include ingredients
            </label>
            <input
              id="disc-filter-include-ingredients"
              value={includeQuery}
              onChange={(e) => setIncludeQuery(e.target.value)}
              onKeyDown={(event) => onIngredientKeyDown('include', event)}
              placeholder="Search ingredient, then press Enter"
              className="w-full rounded-lg border border-border-subtle bg-white px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-botanical"
            />
            {includeSuggestions.length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-1">
                {includeSuggestions.map((ingredient) => (
                  <button
                    key={`inc-suggest-${ingredient}`}
                    type="button"
                    onClick={() => addIngredient('include', ingredient)}
                    className="rounded-full border border-border-subtle bg-paper px-2 py-1 text-xs text-ink hover:bg-soft-blue/40"
                  >
                    {ingredient}
                  </button>
                ))}
              </div>
            ) : null}
            <div className="mt-2 flex min-h-8 flex-wrap gap-2">
              {includeIngredients.map((ingredient) => (
                <button
                  key={`inc-${ingredient}`}
                  type="button"
                  onClick={() => removeIngredient('include', ingredient)}
                  className="rounded-full border border-botanical bg-botanical/15 px-3 py-1.5 text-xs font-medium text-botanical hover:bg-botanical/25"
                >
                  {ingredient} ×
                </button>
              ))}
            </div>
          </div>
          <div>
            <label
              htmlFor="disc-filter-exclude-ingredients"
              className="mb-1 block text-xs font-medium text-ink-muted"
            >
              Exclude ingredients
            </label>
            <input
              id="disc-filter-exclude-ingredients"
              value={excludeQuery}
              onChange={(e) => setExcludeQuery(e.target.value)}
              onKeyDown={(event) => onIngredientKeyDown('exclude', event)}
              placeholder="Search ingredient, then press Enter"
              className="w-full rounded-lg border border-border-subtle bg-white px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-botanical"
            />
            {excludeSuggestions.length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-1">
                {excludeSuggestions.map((ingredient) => (
                  <button
                    key={`exc-suggest-${ingredient}`}
                    type="button"
                    onClick={() => addIngredient('exclude', ingredient)}
                    className="rounded-full border border-border-subtle bg-paper px-2 py-1 text-xs text-ink hover:bg-warm-orange/20"
                  >
                    {ingredient}
                  </button>
                ))}
              </div>
            ) : null}
            <div className="mt-2 flex min-h-8 flex-wrap gap-2">
              {excludeIngredients.map((ingredient) => (
                <button
                  key={`exc-${ingredient}`}
                  type="button"
                  onClick={() => removeIngredient('exclude', ingredient)}
                  className="rounded-full border border-terracotta bg-terracotta/15 px-3 py-1.5 text-xs font-medium text-terracotta hover:bg-terracotta/25"
                >
                  {ingredient} ×
                </button>
              ))}
            </div>
          </div>
        </div>
      </Section>

      <div className="sticky bottom-0 flex flex-wrap gap-2 border-t border-border-subtle bg-paper/95 pt-3">
        <button
          type="button"
          onClick={onApplyFilters}
          className="rounded-lg bg-botanical px-4 py-2 text-sm font-medium text-white hover:bg-botanical-hover"
        >
          Apply filters
        </button>
        <button
          type="button"
          onClick={onResetAll}
          className="rounded-lg border border-border-subtle px-4 py-2 text-sm font-medium text-ink hover:bg-black/[0.04]"
        >
          Reset session filters
        </button>
      </div>
    </div>
  );
}
