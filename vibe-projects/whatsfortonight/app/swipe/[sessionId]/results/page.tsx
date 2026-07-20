'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import { Recipe } from '@/lib/types/recipe';
import Link from 'next/link';

interface Match {
  recipe_id: string;
  matched_at: string;
  recipe?: Recipe;
}

export default function SwipeResultsPage() {
  const params = useParams();
  const sessionId = params.sessionId as string;
  const [matches, setMatches] = useState<Match[]>([]);
  const [participants, setParticipants] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    loadResults();
    
    // Only poll if page is visible and less frequently (30 seconds)
    let interval: NodeJS.Timeout | null = null;
    
    const handleVisibilityChange = () => {
      if (document.hidden) {
        // Stop polling when page is hidden
        if (interval) {
          clearInterval(interval);
          interval = null;
        }
      } else {
        // Resume polling when page is visible
        if (!interval) {
          interval = setInterval(() => loadResults(false), 30000); // Refresh every 30 seconds
        }
      }
    };
    
    // Only start polling if page is visible
    if (!document.hidden) {
      interval = setInterval(() => loadResults(false), 30000); // Refresh every 30 seconds
    }
    
    document.addEventListener('visibilitychange', handleVisibilityChange);
    
    return () => {
      if (interval) {
        clearInterval(interval);
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  const loadResults = async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setRefreshing(true);
    }
    
    try {
      const response = await fetch(`/api/swipe-sessions/${sessionId}/status`, {
        credentials: 'include',
      });
      if (!response.ok) {
        throw new Error('Failed to load results');
      }
      const data = await response.json();
      setMatches(data.matches || []);
      setParticipants(data.participants || []);
    } catch (error) {
      console.error('Error loading results:', error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const handleManualRefresh = () => {
    loadResults(true);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-gray-700" role="status" aria-live="polite">Loading results...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 py-8 px-4">
      <div className="max-w-4xl mx-auto">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-3xl font-bold text-gray-900 mb-2">Session Results</h1>
            <p className="text-gray-700">
              Recipes that everyone liked ({participants.length} participants)
            </p>
          </div>
          <button
            onClick={handleManualRefresh}
            disabled={refreshing}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-2 transition-colors font-medium disabled:opacity-60 disabled:cursor-not-allowed flex items-center gap-2"
            aria-label={refreshing ? 'Refreshing...' : 'Refresh results'}
          >
            <svg
              className={`w-5 h-5 ${refreshing ? 'animate-spin' : ''}`}
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
              />
            </svg>
            {refreshing ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>

        {matches.length === 0 ? (
          <div className="bg-white rounded-lg p-8 text-center">
            <p className="text-gray-700 mb-4">No matches yet. Keep swiping!</p>
            <Link
              href={`/swipe/${sessionId}`}
              className="inline-block bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-2 transition-colors font-medium"
            >
              Continue Swiping
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {matches.map((match) => (
              <Link
                key={match.recipe_id}
                href={`/recipes/${match.recipe_id}`}
                className="block bg-white rounded-lg shadow-md overflow-hidden hover:shadow-lg transition-shadow"
              >
                {match.recipe?.image_url && (
                  <div className="relative w-full h-48 bg-gray-200 overflow-hidden">
                    <img
                      src={match.recipe.image_url}
                      alt={match.recipe.title}
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                    />
                  </div>
                )}
                <div className="p-4">
                  <h3 className="text-lg font-semibold text-gray-900 mb-2 line-clamp-2">
                    {match.recipe?.title || 'Recipe'}
                  </h3>
                    {match.recipe?.description && (
                      <p className="text-sm text-gray-700 mb-3 line-clamp-2">
                        {match.recipe.description}
                      </p>
                    )}
                    <div className="flex items-center gap-4 text-sm text-gray-600">
                    {match.recipe?.prep_time && (
                      <span>Prep: {match.recipe.prep_time}m</span>
                    )}
                    {match.recipe?.cook_time && (
                      <span>Cook: {match.recipe.cook_time}m</span>
                    )}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

