'use client';

import Link from 'next/link';
import { motion, useMotionValue, useTransform, type PanInfo } from 'framer-motion';
import type { DiscoverRecipeAugmentation } from '@/lib/discover/types';
import type { Recipe } from '@/lib/types/recipe';
import type { TonightDirectionPrefs } from './TonightDetailsPanel';

export type TonightRecipe = Recipe &
  DiscoverRecipeAugmentation & {
    isExternal?: boolean;
    externalProvider?: string;
    availability_at_store?: number;
    low_store_availability?: boolean;
    pantry_coverage?: number;
    low_pantry_availability?: boolean;
    /** 0-1 approximate pantry overlap fallback */
    pantryCoverage?: number;
    storeFit?: 'good' | 'mixed' | 'specialty';
    tag?: 'comfort' | 'novel';
  };

type RecommendationBlockProps = {
  primary: TonightRecipe;
  loading?: boolean;
  negativeSwipeCount?: number;
  showDirectionQuestions?: boolean;
  directionPrefs?: TonightDirectionPrefs;
  missingCountOverride?: number | null;
  onPass?: () => void;
  onChoose?: (recipe: TonightRecipe) => void;
  onDirectionChange?: (patch: Partial<TonightDirectionPrefs>) => void;
  onApplyDirection?: () => void;
};

export default function RecommendationBlock({
  primary,
  loading,
  negativeSwipeCount = 0,
  showDirectionQuestions = false,
  directionPrefs,
  missingCountOverride,
  onPass,
  onChoose,
  onDirectionChange,
  onApplyDirection,
}: RecommendationBlockProps) {
  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-[620px] max-w-xl rounded-[1.75rem] bg-black/[0.06]" />
        <div className="h-24 max-w-xl rounded-2xl bg-black/[0.06]" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <section aria-labelledby="tonight-primary-heading">
        <h2 id="tonight-primary-heading" className="sr-only">
          {showDirectionQuestions ? 'Tune tonight direction' : "Tonight's pick"}
        </h2>
        {showDirectionQuestions && directionPrefs && onDirectionChange ? (
          <DirectionQuestionCard
            prefs={directionPrefs}
            onChange={onDirectionChange}
            onApply={onApplyDirection}
          />
        ) : (
          <HeroCard
            key={primary.id}
            recipe={primary}
            missingCountOverride={missingCountOverride}
            onPass={onPass}
            onChoose={onChoose}
          />
        )}
      </section>

      {!showDirectionQuestions ? (
        <p className="mx-auto max-w-xl rounded-2xl border border-border-subtle bg-white px-4 py-3 text-sm text-ink-muted">
          Swipe left to pass, or right to cook and save the signal. After {Math.max(0, 4 - negativeSwipeCount)} more pass{4 - negativeSwipeCount === 1 ? '' : 'es'}, we&apos;ll ask what to change.
        </p>
      ) : null}
    </div>
  );
}

function totalMinutes(recipe: TonightRecipe): number | null {
  const prep = recipe.prep_time ?? 0;
  const cook = recipe.cook_time ?? 0;
  const total = prep + cook;
  if (total > 0) return total;
  return recipe.prep_time ?? recipe.cook_time ?? null;
}

function formatTime(recipe: TonightRecipe): string {
  const minutes = totalMinutes(recipe);
  return minutes != null ? `${minutes} min` : 'Flexible timing';
}

function storagePercent(recipe: TonightRecipe): number | null {
  const raw = recipe.pantry_coverage ?? recipe.pantryCoverage;
  if (typeof raw !== 'number') return null;
  return Math.max(0, Math.min(100, Math.round(raw * 100)));
}

function storageHelper(recipe: TonightRecipe, missingCountOverride?: number | null): string {
  if (typeof missingCountOverride === 'number') {
    if (missingCountOverride === 0) return 'All ingredients ready';
    return `${missingCountOverride} item${missingCountOverride === 1 ? '' : 's'} missing`;
  }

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

function kcalLabel(recipe: TonightRecipe): string {
  return typeof recipe.calories_per_serving === 'number'
    ? `${recipe.calories_estimated ? '~' : ''}${Math.round(recipe.calories_per_serving)} kcal`
    : 'Kcal soon';
}

function proteinLabel(recipe: TonightRecipe): string | null {
  return typeof recipe.protein_g_per_serving === 'number'
    ? `${Math.round(recipe.protein_g_per_serving)}g protein`
    : null;
}

function healthLabel(recipe: TonightRecipe): string {
  switch (recipe.health_label) {
    case 'good_fit':
      return 'Good fit';
    case 'lighter':
      return 'Lighter';
    case 'balanced':
      return 'Balanced';
    case 'higher_protein':
      return 'High protein';
    default:
      return 'Good fit';
  }
}

function badgesForRecipe(recipe: TonightRecipe, missingCountOverride?: number | null): string[] {
  const badges = [healthLabel(recipe)];
  if ((recipe.pantry_coverage ?? recipe.pantryCoverage ?? 0) >= 0.75) badges.push('Pantry-first');
  if (typeof recipe.protein_g_per_serving === 'number' && recipe.protein_g_per_serving >= 25) {
    badges.push('High protein');
  }
  const missingCount = missingCountOverride ?? recipe.missing_ingredient_count;
  if (typeof missingCount === 'number') {
    badges.push(
      missingCount === 0
        ? 'All ingredients ready'
        : `${missingCount} item${missingCount === 1 ? '' : 's'} missing`
    );
  }
  return Array.from(new Set(badges)).slice(0, 3);
}

function HeroCard({
  recipe,
  missingCountOverride,
  onPass,
  onChoose,
}: {
  recipe: TonightRecipe;
  missingCountOverride?: number | null;
  onPass?: () => void;
  onChoose?: (recipe: TonightRecipe) => void;
}) {
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-220, 0, 220], [-5, 0, 5]);
  const passOpacity = useTransform(x, [-140, -35, 0], [1, 0.15, 0]);
  const chooseOpacity = useTransform(x, [0, 35, 140], [0, 0.15, 1]);
  const coverage = storagePercent(recipe);
  const storageValue = coverage != null ? `${coverage}%` : 'Pending';
  const ringColor =
    coverage == null
      ? '#d8d4ca'
      : coverage >= 75
        ? '#879b7d'
        : coverage >= 45
          ? '#e6b94d'
          : '#d97b67';
  const protein = proteinLabel(recipe);
  const badges = badgesForRecipe(recipe, missingCountOverride);

  const handleDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.x < -110) {
      x.set(0);
      onPass?.();
      return;
    }
    if (info.offset.x > 110) {
      x.set(0);
      onChoose?.(recipe);
      return;
    }
    x.set(0);
  };

  return (
    <motion.article
      className="relative mx-auto max-w-xl overflow-hidden rounded-[1.75rem] border border-border-subtle bg-white shadow-sm"
      style={{ x, rotate }}
      drag={onPass || onChoose ? 'x' : false}
      dragConstraints={{ left: -260, right: 260 }}
      dragElastic={0.18}
      onDragEnd={handleDragEnd}
      whileDrag={{ scale: 1.01 }}
    >
      <motion.div
        className="pointer-events-none absolute inset-0 z-20 rounded-[1.75rem] border-4 border-terracotta bg-terracotta/15"
        style={{ opacity: passOpacity }}
        aria-hidden="true"
      >
        <div className="absolute left-5 top-5 -rotate-6 rounded-2xl bg-white/90 px-4 py-2 font-display text-2xl font-bold text-terracotta shadow-sm">
          Not tonight
        </div>
      </motion.div>
      <motion.div
        className="pointer-events-none absolute inset-0 z-20 rounded-[1.75rem] border-4 border-botanical bg-botanical/15"
        style={{ opacity: chooseOpacity }}
        aria-hidden="true"
      >
        <div className="absolute right-5 top-5 rotate-6 rounded-2xl bg-white/90 px-4 py-2 font-display text-2xl font-bold text-botanical shadow-sm">
          Cook this
        </div>
      </motion.div>

      <div className="relative m-3 mb-0 aspect-[4/3] overflow-hidden rounded-[1.5rem] bg-soft-blue/30">
        <Link href={`/recipes/${encodeURIComponent(recipe.id)}`} className="block h-full">
          {recipe.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element -- Recipe images can come from imported external providers.
            <img
              src={recipe.image_url}
              alt={recipe.title ? `${recipe.title} photo` : ''}
              className="absolute inset-0 h-full w-full object-cover"
            />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center text-ink-muted text-sm">
              No photo yet
            </div>
          )}
        </Link>

        <div className="absolute left-3 top-3 rounded-full bg-botanical px-3 py-1.5 text-sm font-semibold text-white shadow-sm">
          {healthLabel(recipe)}
        </div>

        <div className="absolute inset-x-3 bottom-3 rounded-2xl border border-white/70 bg-white/90 p-3 shadow-lg backdrop-blur">
          <div className="flex items-center gap-3">
            <div
              className="grid h-16 w-16 shrink-0 place-items-center rounded-full"
              style={{
                background: `conic-gradient(${ringColor} ${coverage ?? 0}%, rgba(44, 44, 40, 0.1) 0)`,
              }}
              aria-label={`Storage match ${storageValue}`}
            >
              <div className="grid h-12 w-12 place-items-center rounded-full bg-white font-display text-lg font-bold text-ink">
                {storageValue}
              </div>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-ink">Storage match</p>
              <p className="text-xs text-ink-muted">{storageHelper(recipe, missingCountOverride)}</p>
            </div>
            <div className="rounded-2xl bg-paper px-3 py-2 text-right">
              <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">Kcal</p>
              <p className="font-display text-base font-semibold text-ink">{kcalLabel(recipe)}</p>
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-4 p-6">
        <div>
          <h3 className="font-display text-2xl font-bold leading-tight tracking-tight text-ink">
            {recipe.title}
          </h3>
          {recipe.description ? (
            <p className="mt-2 text-sm leading-relaxed text-ink-muted line-clamp-2">
              {recipe.description}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-ink-muted">
          <span>{formatTime(recipe)}</span>
          <span>{recipe.base_servings} servings</span>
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

        <div className="grid grid-cols-2 gap-3 pt-1">
          <Link
            href="#"
            onClick={(event) => {
              event.preventDefault();
              onPass?.();
            }}
            className="inline-flex items-center justify-center rounded-xl border border-border-subtle bg-paper px-4 py-3 text-sm font-semibold text-ink hover:bg-black/[0.04] transition-colors"
          >
            Not now
          </Link>
          <Link
            href={`/recipes/${encodeURIComponent(recipe.id)}`}
            onClick={(event) => {
              if (!onChoose) return;
              event.preventDefault();
              onChoose(recipe);
            }}
            className="inline-flex items-center justify-center rounded-xl bg-botanical px-4 py-3 text-sm font-semibold text-white hover:bg-botanical-hover transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-botanical focus-visible:ring-offset-2"
          >
            Cook tonight
          </Link>
        </div>
      </div>
    </motion.article>
  );
}

function DirectionQuestionCard({
  prefs,
  onChange,
  onApply,
}: {
  prefs: TonightDirectionPrefs;
  onChange: (patch: Partial<TonightDirectionPrefs>) => void;
  onApply?: () => void;
}) {
  const cuisineOptions = ['Italian', 'Asian', 'Mexican', 'Mediterranean'];
  const priorityOptions: Array<[NonNullable<TonightDirectionPrefs['priority']>, string]> = [
    ['highProtein', 'High protein'],
    ['lighter', 'Lighter'],
    ['pantryFirst', 'Pantry-first'],
  ];

  return (
    <section className="mx-auto max-w-xl rounded-[1.5rem] border border-border-subtle bg-white p-5 shadow-sm">
      <h2 className="font-display text-lg font-semibold text-ink">Let&apos;s change direction</h2>
      <p className="mt-1 text-sm text-ink-muted">
        Four passes tells us tonight needs a sharper brief.
      </p>
      <div className="mt-5 space-y-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Cuisine</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {cuisineOptions.map((cuisine) => (
              <button
                key={cuisine}
                type="button"
                onClick={() => onChange({ cuisine: prefs.cuisine === cuisine ? null : cuisine })}
                className={`rounded-full border px-3 py-1.5 text-sm font-medium ${
                  prefs.cuisine === cuisine
                    ? 'border-botanical bg-soft-blue/70 text-ink'
                    : 'border-border-subtle bg-paper text-ink-muted hover:bg-soft-blue/50'
                }`}
              >
                {cuisine}
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Prep time</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {[20, 30, 45].map((minutes) => (
              <button
                key={minutes}
                type="button"
                onClick={() =>
                  onChange({ maxPrepTime: prefs.maxPrepTime === minutes ? null : minutes })
                }
                className={`rounded-full border px-3 py-1.5 text-sm font-medium ${
                  prefs.maxPrepTime === minutes
                    ? 'border-botanical bg-soft-blue/70 text-ink'
                    : 'border-border-subtle bg-paper text-ink-muted hover:bg-soft-blue/50'
                }`}
              >
                Under {minutes} min
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Priority</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {priorityOptions.map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => onChange({ priority: prefs.priority === value ? null : value })}
                className={`rounded-full border px-3 py-1.5 text-sm font-medium ${
                  prefs.priority === value
                    ? 'border-botanical bg-soft-blue/70 text-ink'
                    : 'border-border-subtle bg-paper text-ink-muted hover:bg-soft-blue/50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>
      <button
        type="button"
        onClick={onApply}
        className="mt-5 w-full rounded-xl bg-botanical px-4 py-3 text-sm font-semibold text-white hover:bg-botanical-hover"
      >
        Update recommendations
      </button>
    </section>
  );
}
