'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { totalRecipeMinutes } from '@/lib/discover/signals';
import type { DiscoverRecipeAugmentation } from '@/lib/discover/types';
import type { Recipe } from '@/lib/types/recipe';

type DiscoverRecipe = Recipe &
  DiscoverRecipeAugmentation & {
    uploader_email?: string | null;
    source_provider?: string | null;
    isExternal?: boolean;
    externalProvider?: string;
    availability_at_store?: number;
    low_store_availability?: boolean;
    pantry_coverage?: number;
    low_pantry_availability?: boolean;
    sourceUrl?: string | null;
  };

function formatHealthLabel(label: DiscoverRecipe['health_label']): string | null {
  switch (label) {
    case 'good_fit':
      return 'Good fit for your goal';
    case 'lighter':
      return 'Lighter option';
    case 'balanced':
      return 'Balanced';
    case 'higher_protein':
      return 'Higher protein';
    default:
      return null;
  }
}

function formatMinutes(recipe: DiscoverRecipe): string | null {
  const minutes = totalRecipeMinutes(recipe);
  if (minutes == null) return null;
  return `${minutes} min`;
}

function formatStoragePercent(recipe: DiscoverRecipe): number | null {
  if (typeof recipe.pantry_coverage !== 'number') return null;
  return Math.max(0, Math.min(100, Math.round(recipe.pantry_coverage * 100)));
}

function formatStorageHelper(recipe: DiscoverRecipe): string {
  if (
    typeof recipe.pantry_matched_count === 'number' &&
    typeof recipe.missing_ingredient_count === 'number'
  ) {
    const total = recipe.pantry_matched_count + recipe.missing_ingredient_count;
    if (total > 0) return `${recipe.pantry_matched_count} of ${total} ingredients`;
  }

  if (typeof recipe.missing_ingredient_count === 'number') {
    return `${recipe.missing_ingredient_count} item${recipe.missing_ingredient_count === 1 ? '' : 's'} missing`;
  }

  return 'Compared with your storage';
}

function formatMissingBadge(recipe: DiscoverRecipe): string | null {
  if (typeof recipe.missing_ingredient_count !== 'number') return null;
  if (recipe.missing_ingredient_count === 0) return 'All ingredients ready';
  return `${recipe.missing_ingredient_count} item${recipe.missing_ingredient_count === 1 ? '' : 's'} missing`;
}

function summarizeBadges(recipe: DiscoverRecipe): string[] {
  const badges: string[] = [];
  const sourceTag = (recipe.recipe_data as { _wftCorpusSource?: string } | null | undefined)?._wftCorpusSource;
  if (sourceTag === 'bbc-goodfood') badges.push('BBC Goodfood');
  else if (sourceTag === 'epicurious-13k') badges.push('Epicurious');
  else if (sourceTag === 'streetkitchen') badges.push('Street Kitchen');
  const health = formatHealthLabel(recipe.health_label);
  if (health) badges.push(health);
  if ((recipe.pantry_coverage ?? 0) >= 0.75) badges.push('Pantry-first');
  if (typeof recipe.protein_g_per_serving === 'number' && recipe.protein_g_per_serving >= 25) {
    badges.push('High protein');
  }
  if (recipe.seasonal_now) badges.push('Seasonal now');
  if (recipe.all_missing_available_at_store) badges.push('Easy to find locally');
  const missing = formatMissingBadge(recipe);
  if (missing) badges.push(missing);
  return badges.slice(0, 3);
}

export default function DiscoverRecipeCard({
  recipe,
  hasStorePreference = false,
}: {
  recipe: DiscoverRecipe;
  hasStorePreference?: boolean;
}) {
  const router = useRouter();
  const [existingRecipeId, setExistingRecipeId] = useState<string | null>(null);

  useEffect(() => {
    if (!recipe.isExternal || !recipe.externalProvider) return;
    const run = async () => {
      try {
        const parts = recipe.id.split('-');
        if (parts.length < 3) return;
        const provider = parts[1];
        const externalId = parts.slice(2).join('-');
        const response = await fetch(
          `/api/recipes/check-existing?source=${encodeURIComponent(provider)}&sourceId=${encodeURIComponent(externalId)}`
        );
        if (!response.ok) return;
        const data = await response.json();
        if (data.exists && data.recipe) {
          setExistingRecipeId(data.recipe.id);
        }
      } catch {
        /* keep card usable */
      }
    };
    void run();
  }, [recipe.externalProvider, recipe.id, recipe.isExternal]);

  const href = existingRecipeId
    ? `/recipes/${existingRecipeId}`
    : recipe.isExternal && recipe.externalProvider
      ? '#'
      : `/recipes/${recipe.id}`;

  const handleClick = (event: React.MouseEvent) => {
    if (!recipe.isExternal || !recipe.externalProvider || existingRecipeId) return;
    event.preventDefault();
    const parts = recipe.id.split('-');
    if (parts.length < 3) return;
    const provider = parts[1];
    const externalId = parts.slice(2).join('-');
    router.push(
      `/recipes/import?source=${encodeURIComponent(provider)}&recipeId=${encodeURIComponent(externalId)}`
    );
  };

  const badges = useMemo(() => summarizeBadges(recipe), [recipe]);
  const originalUrl = recipe.source_url?.trim() || recipe.sourceUrl?.trim() || '';
  const storagePercent = formatStoragePercent(recipe);
  const storageValue = storagePercent != null ? `${storagePercent}%` : 'Pending';
  const storageHelper =
    storagePercent != null
      ? formatStorageHelper(recipe)
      : 'Add pantry items to compare storage match';
  const kcal =
    typeof recipe.calories_per_serving === 'number'
      ? `${recipe.calories_estimated ? '~' : ''}${Math.round(recipe.calories_per_serving)} kcal`
      : 'Kcal soon';
  const time = formatMinutes(recipe);
  const protein =
    typeof recipe.protein_g_per_serving === 'number'
      ? `${Math.round(recipe.protein_g_per_serving)}g protein`
      : null;
  const servings = recipe.base_servings ? `${recipe.base_servings} servings` : null;
  const fitBadge = formatHealthLabel(recipe.health_label) ?? 'Good fit';
  const ringColor =
    storagePercent == null
      ? '#d8d4ca'
      : storagePercent >= 75
        ? '#879b7d'
        : storagePercent >= 45
          ? '#e6b94d'
          : '#d97b67';

  return (
    <article className="overflow-hidden rounded-[1.75rem] border border-border-subtle bg-white shadow-sm transition-shadow hover:shadow-md">
      <Link href={href} onClick={handleClick} className="block">
        <div className="relative m-3 mb-0 aspect-[4/3] overflow-hidden rounded-[1.5rem] bg-soft-blue/20">
          {recipe.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element -- Discovery images come from arbitrary external recipe URLs (not enumerable in next.config remotePatterns).
            <img
              src={recipe.image_url}
              alt={recipe.title ? `${recipe.title} photo` : ''}
              loading="lazy"
              decoding="async"
              className="absolute inset-0 h-full w-full object-cover"
            />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center text-sm text-ink-muted">
              No photo yet
            </div>
          )}

          <div className="absolute left-3 top-3 rounded-full bg-botanical px-3 py-1.5 text-xs font-semibold text-white shadow-sm">
            {fitBadge}
          </div>

          <div className="absolute inset-x-3 bottom-3 rounded-2xl border border-white/70 bg-white/90 p-3 shadow-lg backdrop-blur">
            <div className="flex items-center gap-3">
              <div
                className="grid h-16 w-16 shrink-0 place-items-center rounded-full"
                style={{
                  background: `conic-gradient(${ringColor} ${storagePercent ?? 0}%, rgba(44, 44, 40, 0.1) 0)`,
                }}
                aria-label={`Storage match ${storageValue}`}
              >
                <div className="grid h-12 w-12 place-items-center rounded-full bg-white font-display text-lg font-bold text-ink">
                  {storageValue}
                </div>
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ink">Storage match</p>
                <p className="text-xs text-ink-muted">{storageHelper}</p>
              </div>
              <div className="rounded-2xl bg-paper px-3 py-2 text-right">
                <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">Kcal</p>
                <p className="font-display text-base font-semibold text-ink">{kcal}</p>
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-4 p-4 pt-5">
          <div>
            <h3 className="font-display text-lg font-semibold leading-tight text-ink line-clamp-2">
              {recipe.title}
            </h3>
            {recipe.description ? (
              <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-ink-muted">
                {recipe.description}
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-ink-muted">
            <span>{time ?? 'Flexible timing'}</span>
            {servings ? <span>{servings}</span> : null}
            {protein ? <span>{protein}</span> : null}
          </div>

          <div className="flex flex-wrap gap-2">
            {badges.map((badge) => (
              <span
                key={badge}
                className={`rounded-full px-3 py-1.5 text-xs font-medium ${
                  badge.includes('missing')
                    ? 'bg-warm-orange/15 text-terracotta'
                    : 'bg-soft-blue/50 text-ink'
                }`}
              >
                {badge}
              </span>
            ))}
          </div>

          {recipe.availability_notes?.[0] ? (
            <p className="line-clamp-1 text-sm text-ink-muted">{recipe.availability_notes[0]}</p>
          ) : !hasStorePreference ? (
            <p className="line-clamp-1 text-sm text-ink-muted">
              Choose a default store to see shop match.
            </p>
          ) : null}
        </div>
      </Link>

      {originalUrl ? (
        <div className="border-t border-border-subtle px-4 py-3">
          <a
            href={originalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm font-medium text-botanical hover:underline"
          >
            View original recipe
          </a>
        </div>
      ) : null}
    </article>
  );
}
