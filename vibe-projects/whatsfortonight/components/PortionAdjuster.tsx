'use client';

import { useState, useEffect } from 'react';

interface PortionAdjusterProps {
  baseServings: number;
  currentServings: number;
  onServingsChange: (servings: number) => void;
}

export default function PortionAdjuster({
  baseServings,
  currentServings,
  onServingsChange,
}: PortionAdjusterProps) {
  const [servings, setServings] = useState(currentServings);

  useEffect(() => {
    setServings(currentServings);
  }, [currentServings]);

  const handleDecrease = () => {
    if (servings > 1) {
      const newServings = servings - 1;
      setServings(newServings);
      onServingsChange(newServings);
    }
  };

  const handleIncrease = () => {
    const newServings = servings + 1;
    setServings(newServings);
    onServingsChange(newServings);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = parseInt(e.target.value, 10);
    if (!isNaN(value) && value > 0) {
      setServings(value);
      onServingsChange(value);
    }
  };

  return (
    <div className="flex items-center justify-center gap-4 p-4 bg-gray-50 rounded-lg">
      <span className="text-sm font-medium text-gray-700">Servings:</span>
      <div className="flex items-center gap-2">
        <button
          onClick={handleDecrease}
          disabled={servings <= 1}
          className="w-10 h-10 rounded-full bg-white border-2 border-gray-300 flex items-center justify-center text-lg font-semibold text-gray-700 hover:bg-gray-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          aria-label="Decrease servings"
        >
          −
        </button>
        <input
          type="number"
          min="1"
          value={servings}
          onChange={handleInputChange}
          className="w-16 text-center text-lg font-semibold border-2 border-gray-300 rounded-lg py-1 focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-900 bg-white"
        />
        <button
          onClick={handleIncrease}
          className="w-10 h-10 rounded-full bg-white border-2 border-gray-300 flex items-center justify-center text-lg font-semibold text-gray-700 hover:bg-gray-100 transition-colors"
          aria-label="Increase servings"
        >
          +
        </button>
      </div>
    </div>
  );
}

