'use client';

import { useState, useEffect } from 'react';

interface RecipeActionsProps {
  recipeId: string;
}

export default function RecipeActions({ recipeId }: RecipeActionsProps) {
  const [liked, setLiked] = useState(false);
  const [rating, setRating] = useState<number | null>(null);
  const [averageRating, setAverageRating] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadData();
  }, [recipeId]);

  const loadData = async () => {
    try {
      // Load like status
      const likeResponse = await fetch(`/api/recipes/like?recipe_id=${recipeId}`, {
        credentials: 'include',
      });
      if (likeResponse.ok) {
        const { liked: likedData } = await likeResponse.json();
        setLiked(likedData);
      }

      // Load user rating
      const ratingResponse = await fetch(`/api/recipes/rating?recipe_id=${recipeId}`, {
        credentials: 'include',
      });
      if (ratingResponse.ok) {
        const { rating: ratingData } = await ratingResponse.json();
        setRating(ratingData);
      }

      // Load average rating
      const avgResponse = await fetch(`/api/recipes/${recipeId}/rating`, {
        credentials: 'include',
      });
      if (avgResponse.ok) {
        const { average_rating } = await avgResponse.json();
        setAverageRating(average_rating);
      }
    } catch (error) {
      console.error('Error loading recipe actions:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleLike = async () => {
    try {
      const response = await fetch('/api/recipes/like', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recipe_id: recipeId }),
      });

      if (response.ok) {
        const { liked: newLiked } = await response.json();
        setLiked(newLiked);
      }
    } catch (error) {
      console.error('Error toggling like:', error);
    }
  };

  const handleRating = async (newRating: number) => {
    try {
      const response = await fetch('/api/recipes/rating', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recipe_id: recipeId, rating: newRating }),
      });

      if (response.ok) {
        const { rating: newRatingData } = await response.json();
        setRating(newRatingData);
        // Reload average rating
        const avgResponse = await fetch(`/api/recipes/${recipeId}/rating`, {
          credentials: 'include',
        });
        if (avgResponse.ok) {
          const { average_rating } = await avgResponse.json();
          setAverageRating(average_rating);
        }
      }
    } catch (error) {
      console.error('Error setting rating:', error);
    }
  };

  if (loading) {
    return <div className="h-12"></div>;
  }

  return (
    <div className="flex items-center gap-6 mb-6 p-4 bg-white rounded-lg border-2 border-gray-300">
      <button
        onClick={handleLike}
        className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 ${
          liked
            ? 'bg-red-200 text-red-900 hover:bg-red-300 focus:ring-red-600'
            : 'bg-gray-200 text-gray-900 hover:bg-gray-300 focus:ring-gray-600'
        }`}
        aria-label={liked ? 'Unlike recipe' : 'Like recipe'}
        aria-pressed={liked}
      >
        <span className="text-xl" aria-hidden="true">{liked ? '❤️' : '🤍'}</span>
        <span className="font-semibold">{liked ? 'Liked' : 'Like'}</span>
      </button>

      <div className="flex items-center gap-2">
        <span className="text-sm text-gray-700 font-medium">Rate:</span>
        <div role="radiogroup" aria-label="Recipe rating">
          {[1, 2, 3, 4, 5].map((star) => (
            <button
              key={star}
              onClick={() => handleRating(star)}
              className={`text-2xl transition-transform hover:scale-110 focus:outline-none focus:ring-2 focus:ring-yellow-500 focus:ring-offset-2 rounded ${
                rating && star <= rating ? 'text-yellow-600' : 'text-gray-400'
              }`}
              aria-label={`Rate ${star} out of 5`}
              role="radio"
              aria-checked={rating === star}
            >
              ★
            </button>
          ))}
        </div>
        {rating && (
          <span className="text-sm text-gray-700 ml-2 font-medium">({rating}/5)</span>
        )}
      </div>

      {averageRating !== null && (
        <div className="ml-auto text-sm text-gray-700">
          Average rating: <span className="font-semibold">{averageRating.toFixed(1)}</span> / 5
        </div>
      )}
    </div>
  );
}

