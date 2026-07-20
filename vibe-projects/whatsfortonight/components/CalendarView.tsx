'use client';

import { useState, useEffect } from 'react';
import { startOfWeek, addDays, format, parseISO } from 'date-fns';
import { Recipe } from '@/lib/types/recipe';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

interface CalendarViewProps {
  weekStartDate: Date;
  meals: {
    monday?: string | null;
    tuesday?: string | null;
    wednesday?: string | null;
    thursday?: string | null;
    friday?: string | null;
    saturday?: string | null;
    sunday?: string | null;
  };
  recipes: Recipe[];
  onDayClick: (day: string, recipeId: string | null) => void;
  onRecipeSelect: (day: string) => void;
}

export default function CalendarView({
  weekStartDate,
  meals,
  recipes,
  onDayClick,
  onRecipeSelect,
}: CalendarViewProps) {
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [showRecipeSelector, setShowRecipeSelector] = useState(false);

  const weekStart = startOfWeek(weekStartDate, { weekStartsOn: 1 });
  const weekDays = DAYS.map((day, index) => ({
    day,
    date: addDays(weekStart, index),
    key: day.toLowerCase(),
  }));

  const handleDayClick = (dayKey: string) => {
    setSelectedDay(dayKey);
    setShowRecipeSelector(true);
  };

  const handleRecipeSelect = (recipeId: string) => {
    if (selectedDay) {
      onDayClick(selectedDay, recipeId);
      setShowRecipeSelector(false);
      setSelectedDay(null);
    }
  };

  const getRecipeForDay = (dayKey: string): Recipe | null => {
    const recipeId = meals[dayKey as keyof typeof meals];
    if (!recipeId) return null;
    return recipes.find((r) => r.id === recipeId) || null;
  };

  return (
    <div className="w-full">
      <div className="grid grid-cols-7 gap-4">
        {weekDays.map(({ day, date, key }) => {
          const recipe = getRecipeForDay(key);
          return (
            <div
              key={key}
              className="border-2 border-gray-300 rounded-lg p-4 min-h-[200px] bg-white hover:border-blue-500 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-600 focus-within:ring-offset-2 transition-colors cursor-pointer"
              onClick={() => handleDayClick(key)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleDayClick(key);
                }
              }}
              aria-label={`Add recipe for ${day}`}
            >
              <div className="text-sm font-semibold text-gray-700 mb-2">
                {day}
              </div>
              <div className="text-xs text-gray-600 mb-3">
                {format(date, 'MMM d')}
              </div>
              {recipe ? (
                <div className="space-y-2">
                  {recipe.image_url && (
                    <img
                      src={recipe.image_url}
                      alt={recipe.title}
                      className="w-full h-24 object-cover rounded"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                    />
                  )}
                  <h4 className="font-medium text-sm text-gray-900 line-clamp-2">
                    {recipe.title}
                  </h4>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onDayClick(key, null);
                    }}
                    className="text-xs text-red-700 hover:text-red-900 font-medium focus:outline-none focus:ring-2 focus:ring-red-600 focus:ring-offset-2 rounded"
                    aria-label={`Remove recipe from ${day}`}
                  >
                    Remove
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-center h-24 text-gray-600 text-sm">
                  Click to add recipe
                </div>
              )}
            </div>
          );
        })}
      </div>

      {showRecipeSelector && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-2xl w-full mx-4 max-h-[80vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-xl font-bold">Select Recipe for {selectedDay}</h3>
              <button
                onClick={() => {
                  setShowRecipeSelector(false);
                  setSelectedDay(null);
                }}
                className="text-gray-700 hover:text-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-600 focus:ring-offset-2 rounded p-1"
                aria-label="Close recipe selector"
              >
                ✕
              </button>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
              {recipes.map((recipe) => (
                <div
                  key={recipe.id}
                  onClick={() => handleRecipeSelect(recipe.id)}
                  className="border-2 border-gray-300 rounded-lg p-3 cursor-pointer hover:border-blue-500 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-600 focus-within:ring-offset-2 transition-colors"
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleRecipeSelect(recipe.id);
                    }
                  }}
                  aria-label={`Select recipe: ${recipe.title}`}
                >
                  {recipe.image_url && (
                    <img
                      src={recipe.image_url}
                      alt={recipe.title}
                      className="w-full h-24 object-cover rounded mb-2"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                    />
                  )}
                  <h4 className="font-medium text-sm text-gray-900 line-clamp-2">
                    {recipe.title}
                  </h4>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

