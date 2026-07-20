'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { RecipeMatch } from '@/lib/matching';
import { Recipe } from '@/lib/types/recipe';

export default function ShelfSuggestionsPage() {
  const [matches, setMatches] = useState<RecipeMatch[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadSuggestions();
  }, []);

  const loadSuggestions = async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/shelf/recipes?limit=50', {
        credentials: 'include',
      });
      if (!response.ok) {
        throw new Error('Failed to load suggestions');
      }
      const { matches: matchesData } = await response.json();
      setMatches(matchesData || []);
    } catch (error) {
      console.error('Error loading suggestions:', error);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-gray-700" role="status" aria-live="polite">Loading suggestions...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 py-8 px-4">
      <div className="max-w-6xl mx-auto">
        <div className="flex justify-between items-center mb-8">
          <h1 className="text-3xl font-bold text-gray-900">Recipe Suggestions</h1>
          <Link
            href="/fridge"
            className="text-botanical hover:text-botanical-hover font-medium underline focus:outline-none focus:ring-2 focus:ring-botanical focus:ring-offset-2 rounded"
          >
            ← Back to Storage
          </Link>
        </div>

        {matches.length === 0 ? (
          <div className="bg-white rounded-lg p-8 text-center">
            <p className="text-gray-700 mb-4">No recipe suggestions available.</p>
            <p className="text-sm text-gray-600">Add more items to your shelf to get suggestions!</p>
          </div>
        ) : (
          <div className="space-y-6">
            {matches.map((match) => (
              <Link
                key={match.recipe.id}
                href={`/recipes/${match.recipe.id}`}
                className="block bg-white rounded-lg shadow-md overflow-hidden hover:shadow-lg transition-shadow"
              >
                <div className="md:flex">
                  {match.recipe.image_url && (
                    <div className="md:w-48 w-full h-48 md:h-auto bg-gray-200 overflow-hidden">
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
                  <div className="flex-1 p-6">
                    <div className="flex justify-between items-start mb-2">
                      <h3 className="text-xl font-semibold text-gray-900">
                        {match.recipe.title}
                      </h3>
                      <span
                        className={`px-3 py-1 rounded-full text-sm font-semibold ${
                          match.match_percentage === 100
                            ? 'bg-green-200 text-green-900'
                            : 'bg-yellow-200 text-yellow-900'
                        }`}
                        aria-label={`${match.match_percentage} percent match`}
                      >
                        {match.match_percentage}% match
                      </span>
                    </div>
                    {match.recipe.description && (
                      <p className="text-gray-700 mb-4 line-clamp-2">
                        {match.recipe.description}
                      </p>
                    )}
                    <div className="grid grid-cols-2 gap-4 text-sm">
                      <div>
                        <p className="text-gray-700 mb-1 font-medium">Matching ingredients:</p>
                        <p className="text-green-800 font-semibold">
                          {match.matching_ingredients.length} / {match.recipe.recipe_data.ingredients.length}
                        </p>
                        <ul className="text-xs text-gray-700 mt-1">
                          {match.matching_ingredients.slice(0, 3).map((ing, i) => (
                            <li key={i}>• {ing}</li>
                          ))}
                          {match.matching_ingredients.length > 3 && (
                            <li>+ {match.matching_ingredients.length - 3} more</li>
                          )}
                        </ul>
                      </div>
                      {match.missing_ingredients.length > 0 && (
                        <div>
                          <p className="text-gray-700 mb-1 font-medium">Missing ingredients:</p>
                          <ul className="text-xs text-gray-700">
                            {match.missing_ingredients.slice(0, 3).map((ing, i) => (
                              <li key={i}>• {ing}</li>
                            ))}
                            {match.missing_ingredients.length > 3 && (
                              <li>+ {match.missing_ingredients.length - 3} more</li>
                            )}
                          </ul>
                        </div>
                      )}
                    </div>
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

