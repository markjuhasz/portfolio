'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import SwipeCard from '@/components/SwipeCard';
import { Recipe } from '@/lib/types/recipe';

export default function SwipeSessionPage() {
  const params = useParams();
  const router = useRouter();
  const sessionId = params.sessionId as string;
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [swiping, setSwiping] = useState(false);
  const [sessionCode, setSessionCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    loadRecipes();
    loadSessionInfo();
  }, [sessionId]);

  const loadRecipes = async () => {
    setLoading(true);
    try {
      const response = await fetch(
        `/api/swipe-sessions/${sessionId}/recipes?limit=20`,
        { credentials: 'include' }
      );
      if (!response.ok) {
        throw new Error('Failed to load recipes');
      }
      const { recipes: recipesData } = await response.json();
      setRecipes(recipesData || []);
    } catch (error) {
      console.error('Error loading recipes:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadSessionInfo = async () => {
    try {
      const response = await fetch(`/api/swipe-sessions/${sessionId}/status`, {
        credentials: 'include',
      });
      if (response.ok) {
        const data = await response.json();
        setSessionCode(data.session?.session_code || null);
      }
    } catch (error) {
      console.error('Error loading session info:', error);
    }
  };

  const handleCopyCode = async () => {
    if (!sessionCode) return;
    
    try {
      await navigator.clipboard.writeText(sessionCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (error) {
      console.error('Failed to copy code:', error);
    }
  };

  const handleSwipe = async (direction: 'left' | 'right') => {
    if (swiping || currentIndex >= recipes.length) return;

    setSwiping(true);
    const recipe = recipes[currentIndex];
    const action = direction === 'right' ? 'like' : 'dislike';

    try {
      await fetch(`/api/swipe-sessions/${sessionId}/swipe`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipe_id: recipe.id,
          action,
        }),
      });

      setCurrentIndex(currentIndex + 1);

      // Load more recipes if we're running low
      if (currentIndex >= recipes.length - 3) {
        loadRecipes();
      }
    } catch (error) {
      console.error('Error recording swipe:', error);
    } finally {
      setSwiping(false);
    }
  };

  const handleManualLike = () => {
    handleSwipe('right');
  };

  const handleManualDislike = () => {
    handleSwipe('left');
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-gray-700" role="status" aria-live="polite">Loading recipes...</div>
      </div>
    );
  }

  if (recipes.length === 0) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
        <div className="text-center">
          <h2 className="text-2xl font-bold text-gray-900 mb-4">No more recipes!</h2>
          <p className="text-gray-700 mb-6">Check the results to see your matches.</p>
          <button
            onClick={() => router.push(`/swipe/${sessionId}/results`)}
            className="bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-2 transition-colors font-medium"
          >
            View Results
          </button>
        </div>
      </div>
    );
  }

  const visibleRecipes = recipes.slice(currentIndex, currentIndex + 3);

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-purple-50 py-8 px-4">
      <div className="max-w-md mx-auto">
        {/* Session Code at Top */}
        {sessionCode && (
          <div className="mb-4 bg-white rounded-lg p-4 border-2 border-blue-400 shadow-md">
            <div className="flex items-center justify-between">
              <div className="flex-1">
                <p className="text-sm text-gray-600 mb-1">Session Code</p>
                <p className="text-2xl font-bold text-blue-800 tracking-wider" aria-label={`Session code: ${sessionCode}`}>
                  {sessionCode}
                </p>
              </div>
              <button
                onClick={handleCopyCode}
                className="ml-4 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-2 transition-colors font-medium flex items-center gap-2"
                aria-label={copied ? 'Code copied!' : 'Copy session code'}
              >
                {copied ? (
                  <>
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                    Copied!
                  </>
                ) : (
                  <>
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                    </svg>
                    Copy
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        <div className="mb-6 flex justify-between items-center">
          <h1 className="text-2xl font-bold text-gray-900">Swipe Recipes</h1>
          <button
            onClick={() => router.push(`/swipe/${sessionId}/results`)}
            className="text-blue-700 hover:text-blue-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-2 rounded underline"
          >
            View Results
          </button>
        </div>

        <div className="relative h-[600px]">
          {visibleRecipes.map((recipe, index) => (
            <SwipeCard
              key={recipe.id}
              recipe={recipe}
              onSwipe={handleSwipe}
              index={index}
              disabled={swiping || currentIndex >= recipes.length}
            />
          ))}
        </div>

        <div className="mt-8 flex justify-center gap-4">
          <button
            onClick={handleManualDislike}
            disabled={swiping || currentIndex >= recipes.length}
            className="px-8 py-4 bg-red-600 text-white rounded-full font-medium hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-red-600 focus:ring-offset-2 transition-colors disabled:opacity-60 disabled:cursor-not-allowed disabled:bg-gray-400"
            aria-label="Dislike recipe"
          >
            ✕ Dislike
          </button>
          <button
            onClick={handleManualLike}
            disabled={swiping || currentIndex >= recipes.length}
            className="px-8 py-4 bg-green-600 text-white rounded-full font-medium hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-green-600 focus:ring-offset-2 transition-colors disabled:opacity-60 disabled:cursor-not-allowed disabled:bg-gray-400"
            aria-label="Like recipe"
          >
            ♥ Like
          </button>
        </div>

        <div className="mt-4 text-center text-sm text-gray-700" role="status" aria-live="polite">
          {recipes.length - currentIndex} recipes remaining
        </div>
      </div>
    </div>
  );
}

