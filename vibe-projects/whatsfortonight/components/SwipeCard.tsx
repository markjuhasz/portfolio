'use client';

import { Recipe } from '@/lib/types/recipe';
import { motion, PanInfo, useMotionValue, useTransform } from 'framer-motion';
import { useState, useEffect } from 'react';

interface SwipeCardProps {
  recipe: Recipe;
  onSwipe: (direction: 'left' | 'right') => void;
  index: number;
  disabled?: boolean;
}

export default function SwipeCard({ recipe, onSwipe, index, disabled = false }: SwipeCardProps) {
  const [exitX, setExitX] = useState(0);
  const [dragX, setDragX] = useState(0);
  const x = useMotionValue(0);
  
  // Track x position changes using useEffect
  useEffect(() => {
    if (index !== 0) return;
    
    const unsubscribe = x.on("change", (latest) => {
      setDragX(latest);
    });
    
    return unsubscribe;
  }, [x, index]);

  const formatTime = (minutes: number | null) => {
    if (!minutes) return null;
    if (minutes < 60) return `${minutes}m`;
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  };

  const handleDragEnd = (_e: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (Math.abs(info.offset.x) > 100) {
      setExitX(info.offset.x > 0 ? 1000 : -1000);
      onSwipe(info.offset.x > 0 ? 'right' : 'left');
    } else {
      // Reset position if drag wasn't far enough
      setDragX(0);
      x.set(0);
    }
  };
  
  // Reset dragX when card exits
  useEffect(() => {
    if (exitX !== 0) {
      setDragX(0);
      x.set(0);
    }
  }, [exitX, x]);

  // Calculate rotation and opacity based on drag
  const rotate = dragX !== 0 ? (dragX > 0 ? dragX * 0.1 : dragX * 0.1) : 0;
  const opacity = Math.min(Math.abs(dragX) / 200, 0.8);
  const isLiking = dragX > 50;
  const isDisliking = dragX < -50;

  return (
    <motion.div
      className="absolute w-full max-w-sm mx-auto cursor-grab active:cursor-grabbing"
      style={{
        zIndex: 10 - index,
        rotate: index === 0 ? rotate : (index % 2 === 0 ? 2 : -2),
        x: index === 0 ? x : 0,
      }}
      initial={{ scale: 1 - index * 0.05, y: index * 10 }}
      animate={{
        x: exitX,
        rotate: exitX !== 0 ? (exitX > 0 ? 20 : -20) : (index === 0 ? rotate : (index % 2 === 0 ? 2 : -2)),
        scale: exitX !== 0 ? 0.8 : 1 - index * 0.05,
        opacity: exitX !== 0 ? 0 : 1 - index * 0.2,
      }}
      transition={{ type: 'spring', stiffness: 300, damping: 30 }}
      drag={index === 0 && !disabled ? "x" : false}
      dragConstraints={{ left: -500, right: 500 }}
      dragElastic={0.2}
      onDragEnd={handleDragEnd}
      whileDrag={{ scale: 1.05 }}
    >
      <div className="bg-white rounded-2xl shadow-xl overflow-hidden relative">
        {/* Visual indicators for swipe direction */}
        {index === 0 && (
          <>
            {/* Like indicator (green) - appears when swiping right */}
            {isLiking && (
              <motion.div
                className="absolute inset-0 bg-green-500 bg-opacity-20 border-4 border-green-500 rounded-2xl pointer-events-none z-10"
                initial={{ opacity: 0 }}
                animate={{ opacity }}
                style={{ opacity }}
              >
                <div className="absolute inset-0 flex items-center justify-center">
                  <motion.div
                    className="text-green-600 text-6xl font-bold"
                    initial={{ scale: 0 }}
                    animate={{ scale: Math.min(Math.abs(dragX) / 200, 1) }}
                  >
                    ♥ LIKE
                  </motion.div>
                </div>
              </motion.div>
            )}
            
            {/* Dislike indicator (red) - appears when swiping left */}
            {isDisliking && (
              <motion.div
                className="absolute inset-0 bg-red-500 bg-opacity-20 border-4 border-red-500 rounded-2xl pointer-events-none z-10"
                initial={{ opacity: 0 }}
                animate={{ opacity }}
                style={{ opacity }}
              >
                <div className="absolute inset-0 flex items-center justify-center">
                  <motion.div
                    className="text-red-600 text-6xl font-bold"
                    initial={{ scale: 0 }}
                    animate={{ scale: Math.min(Math.abs(dragX) / 200, 1) }}
                  >
                    ✕ DISLIKE
                  </motion.div>
                </div>
              </motion.div>
            )}
          </>
        )}
        {recipe.image_url ? (
          <div className="relative w-full h-64 bg-gray-200 overflow-hidden">
            <img
              src={recipe.image_url}
              alt={recipe.title}
              className="w-full h-full object-cover"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          </div>
        ) : (
          <div className="w-full h-64 bg-gradient-to-br from-blue-400 to-purple-500 flex items-center justify-center">
            <span className="text-white text-2xl font-bold">{recipe.title.charAt(0)}</span>
          </div>
        )}
        <div className="p-6">
          <h3 className="text-2xl font-bold text-gray-900 mb-2">{recipe.title}</h3>
          {recipe.description && (
            <p className="text-gray-700 mb-4 line-clamp-2">{recipe.description}</p>
          )}
          <div className="flex items-center gap-4 text-sm text-gray-700 mb-4">
            {recipe.prep_time && (
              <span>Prep: {formatTime(recipe.prep_time)}</span>
            )}
            {recipe.cook_time && (
              <span>Cook: {formatTime(recipe.cook_time)}</span>
            )}
            <span>{recipe.base_servings} servings</span>
          </div>
          {recipe.cuisine && (
            <span className="inline-block px-3 py-1 bg-blue-200 text-blue-900 rounded-full text-sm font-semibold">
              {recipe.cuisine}
            </span>
          )}
        </div>
      </div>
    </motion.div>
  );
}

