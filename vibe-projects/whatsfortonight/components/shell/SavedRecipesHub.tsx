'use client';

import { useState, useEffect } from 'react';
import { Recipe } from '@/lib/types/recipe';
import RecipeCard from '@/components/RecipeCard';
import Link from 'next/link';
import PageHeader from '@/components/shell/PageHeader';
import { getSelectedStore } from '@/lib/app-preferences';

interface RecipeWithUploader extends Recipe {
  uploader_email?: string | null;
  pantry_coverage?: number;
  low_pantry_availability?: boolean;
  availability_at_store?: number;
  low_store_availability?: boolean;
}

export default function SavedRecipesHub() {
  const [recipes, setRecipes] = useState<RecipeWithUploader[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'uploads' | 'likes' | 'all'>('all');

  useEffect(() => {
    loadRecipes();
  }, [activeTab]);

  const loadRecipes = async () => {
    try {
      setLoading(true);
      const storeId = getSelectedStore().storeId;
      const qs = new URLSearchParams({ type: activeTab });
      if (storeId) qs.set('store_id', storeId);
      const response = await fetch(`/api/recipes/my-recipes?${qs.toString()}`, {
        credentials: 'include',
      });
      if (response.ok) {
        const data = await response.json();
        if (data.recipes) {
          setRecipes(data.recipes);
        }
      }
    } catch (error) {
      console.error('Error loading recipes:', error);
    } finally {
      setLoading(false);
    }
  };

  const tabBtn = (id: typeof activeTab, label: string) => (
    <button
      type="button"
      onClick={() => setActiveTab(id)}
      role="tab"
      aria-selected={activeTab === id}
      className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-botanical ${
        activeTab === id
          ? 'bg-botanical text-white'
          : 'text-ink-muted hover:bg-black/[0.04] hover:text-ink'
      }`}
    >
      {label}
    </button>
  );

  return (
    <div>
      <PageHeader
        title="Saved"
        description="Your repertoire — cook again, send to the planner, or leave a quick signal after meals."
        action={
          <div className="flex flex-col items-end gap-2 sm:flex-row sm:items-center sm:gap-4">
            <Link
              href="/recipes/new?import=url"
              className="text-sm font-medium text-ink hover:text-botanical hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-botanical rounded"
            >
              Import from link
            </Link>
            <Link
              href="/browse/discovery"
              className="text-sm font-medium text-botanical hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-botanical rounded"
            >
              Browse for more
            </Link>
          </div>
        }
      />

      <div className="flex flex-wrap gap-2 mb-8" role="tablist" aria-label="Saved filters">
        {tabBtn('all', 'All')}
        {tabBtn('uploads', 'Uploads')}
        {tabBtn('likes', 'Liked')}
      </div>

      <p className="mb-6 text-sm text-ink-muted">
        Add your own:{' '}
        <Link
          href="/recipes/new"
          className="font-medium text-botanical hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-botanical rounded"
        >
          Paste recipe text
        </Link>
        <span className="mx-2 text-border-subtle" aria-hidden>
          ·
        </span>
        <Link
          href="/recipes/new?import=url"
          className="font-medium text-botanical hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-botanical rounded"
        >
          Import from link
        </Link>
      </p>

      <div role="tabpanel">
        {loading ? (
          <div className="text-center py-16 text-ink-muted" role="status">
            Loading…
          </div>
        ) : !recipes || recipes.length === 0 ? (
          <div className="text-center py-16 rounded-2xl border border-border-subtle bg-white">
            <p className="text-ink-muted mb-6">
              {activeTab === 'uploads'
                ? "You haven't uploaded recipes yet."
                : activeTab === 'likes'
                  ? "No liked recipes yet."
                  : 'Nothing saved yet.'}
            </p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center items-center">
              <Link
                href="/recipes/new"
                className="inline-block bg-botanical text-white px-6 py-3 rounded-lg hover:bg-botanical-hover font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-botanical focus-visible:ring-offset-2"
              >
                Paste recipe text
              </Link>
              <Link
                href="/recipes/new?import=url"
                className="inline-block border border-botanical text-botanical px-6 py-3 rounded-lg hover:bg-botanical/5 font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-botanical focus-visible:ring-offset-2"
              >
                Import from link
              </Link>
            </div>
          </div>
        ) : (
          <>
            <p className="mb-4 text-sm text-ink-muted">
              {recipes.length} recipe{recipes.length !== 1 ? 's' : ''}
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {recipes.map((recipe) => (
                <RecipeCard key={recipe.id} recipe={recipe} />
              ))}
            </div>
          </>
        )}
      </div>

      <section className="mt-14 pt-10 border-t border-border-subtle">
        <h2 className="font-display text-lg font-semibold text-ink mb-2">
          Recent feedback
        </h2>
        <p className="text-sm text-ink-muted mb-4">
          When you tap “Loved it” or “Too much effort” on Tonight, it shows up
          here — placeholder until the feedback API lands.
        </p>
        <p className="text-sm text-ink-muted italic">No entries yet.</p>
      </section>
    </div>
  );
}
