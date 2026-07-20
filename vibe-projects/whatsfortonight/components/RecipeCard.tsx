'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Recipe } from '@/lib/types/recipe';

interface RecipeCardProps {
  recipe: Recipe & {
    uploader_email?: string | null;
    source_provider?: string | null;
    isExternal?: boolean;
    externalProvider?: string;
    availability_at_store?: number;
    low_store_availability?: boolean;
    pantry_coverage?: number;
    low_pantry_availability?: boolean;
    /** Discover feed may use camelCase */
    sourceUrl?: string | null;
  };
}

export default function RecipeCard({ recipe }: RecipeCardProps) {
  const router = useRouter();
  const [checking, setChecking] = useState(false);
  const [existingRecipeId, setExistingRecipeId] = useState<string | null>(null);

  useEffect(() => {
    // Check if external recipe already exists in system
    if (recipe.isExternal && recipe.externalProvider) {
      checkExistingRecipe();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recipe.isExternal, recipe.externalProvider, recipe.id]);

  const checkExistingRecipe = async () => {
    if (!recipe.isExternal || !recipe.externalProvider) return;

    try {
      setChecking(true);
      // Extract provider and ID from external recipe ID
      const parts = recipe.id.split('-');
      if (parts.length < 3) return;
      const provider = parts[1];
      const externalId = parts.slice(2).join('-');

      const response = await fetch(
        `/api/recipes/check-existing?source=${encodeURIComponent(provider)}&sourceId=${encodeURIComponent(externalId)}`
      );

      if (response.ok) {
        const data = await response.json();
        if (data.exists && data.recipe) {
          setExistingRecipeId(data.recipe.id);
        }
      }
    } catch (error) {
      console.error('Error checking existing recipe:', error);
    } finally {
      setChecking(false);
    }
  };

  const handleClick = (e: React.MouseEvent) => {
    // If external recipe and not already imported, go to import page
    if (recipe.isExternal && recipe.externalProvider && !existingRecipeId) {
      e.preventDefault();
      const parts = recipe.id.split('-');
      if (parts.length >= 3) {
        const provider = parts[1];
        const externalId = parts.slice(2).join('-');
        router.push(`/recipes/import?source=${encodeURIComponent(provider)}&recipeId=${encodeURIComponent(externalId)}`);
      }
    }
    // If already exists, go to existing recipe (default Link behavior)
  };

  const formatTime = (minutes: number | null) => {
    if (!minutes) return null;
    if (minutes < 60) return `${minutes}m`;
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  };

  // Determine the href - use existing recipe ID if found, otherwise use import page for external
  const href = existingRecipeId
    ? `/recipes/${existingRecipeId}`
    : recipe.isExternal && recipe.externalProvider
    ? '#' // Will be handled by onClick
    : `/recipes/${recipe.id}`;

  const storeMuted =
    recipe.low_store_availability &&
    typeof recipe.availability_at_store === 'number';

  const pantryMuted =
    recipe.low_pantry_availability &&
    typeof recipe.pantry_coverage === 'number';

  const dimCard = storeMuted || pantryMuted;

  const originalUrl =
    recipe.source_url?.trim() || recipe.sourceUrl?.trim() || '';

  return (
    <div
      className={`rounded-lg shadow-md overflow-hidden hover:shadow-lg transition-shadow ${
        dimCard ? 'opacity-70' : ''
      } ${
        recipe.isExternal && !existingRecipeId
          ? 'bg-blue-50 border-2 border-blue-200'
          : recipe.isExternal && existingRecipeId
          ? 'bg-white border-2 border-blue-100'
          : 'bg-white border-2 border-transparent'
      }`}
    >
      <Link href={href} onClick={handleClick} className="block">
        {recipe.image_url && (
          <div className="relative w-full h-48 bg-gray-200 overflow-hidden">
            <img
              src={recipe.image_url}
              alt={recipe.title}
              className="w-full h-full object-cover"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          </div>
        )}
        <div className="p-4">
          <div className="flex items-start justify-between mb-2">
            <h3 className="text-lg font-semibold text-gray-900 line-clamp-2 flex-1">
              {recipe.title}
            </h3>
            <div className="flex gap-2 ml-2 flex-shrink-0">
              {recipe.isExternal && recipe.externalProvider ? (
                <span className="px-2 py-1 text-xs bg-blue-100 text-blue-700 rounded font-medium border border-blue-200">
                  {existingRecipeId ? 'Imported' : 'External'}
                </span>
              ) : recipe.source_provider && recipe.source_provider !== 'user' ? (
                <span className="px-2 py-1 text-xs bg-purple-100 text-purple-700 rounded capitalize font-medium border border-purple-200">
                  {recipe.source_provider}
                </span>
              ) : (
                <span className="px-2 py-1 text-xs bg-green-100 text-green-700 rounded font-medium border border-green-200">
                  Local
                </span>
              )}
            </div>
          </div>
          {recipe.description && (
            <p className="text-sm text-gray-600 mb-3 line-clamp-2">
              {recipe.description}
            </p>
          )}
          <div className="flex items-center gap-4 text-sm text-gray-500 mb-2">
            {recipe.prep_time && (
              <span>Prep: {formatTime(recipe.prep_time)}</span>
            )}
            {recipe.cook_time && (
              <span>Cook: {formatTime(recipe.cook_time)}</span>
            )}
            <span>{recipe.base_servings} servings</span>
          </div>
          {typeof recipe.pantry_coverage === 'number' ||
          typeof recipe.availability_at_store === 'number' ? (
            <div className="text-xs text-gray-500 mb-2 space-y-0.5">
              {typeof recipe.pantry_coverage === 'number' ? (
                <p>
                  Pantry match ~{Math.round(recipe.pantry_coverage * 100)}%
                  {recipe.low_pantry_availability
                    ? ' — several ingredients not in your pantry'
                    : ''}
                </p>
              ) : null}
              {typeof recipe.availability_at_store === 'number' ? (
                <p>
                  Store match ~{Math.round(recipe.availability_at_store * 100)}%
                  {recipe.low_store_availability
                    ? ' — some ingredients are uncommon at your default store'
                    : ''}
                </p>
              ) : null}
            </div>
          ) : null}
          {recipe.uploader_email && (
            <div className="text-xs text-gray-500 mt-2">
              By {recipe.uploader_email}
            </div>
          )}
        </div>
      </Link>
      {originalUrl ? (
        <div className="px-4 pb-4 pt-0">
          <a
            href={originalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex text-sm font-medium text-blue-700 hover:text-blue-900 hover:underline"
          >
            View original recipe
          </a>
        </div>
      ) : null}
    </div>
  );
}

