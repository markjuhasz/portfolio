-- Migration: Add Recipe Source Tracking
-- Adds columns to track where recipes came from (user upload, external APIs, etc.)

-- Add source tracking columns to recipes table
ALTER TABLE public.recipes
ADD COLUMN IF NOT EXISTS source_provider TEXT DEFAULT 'user',
ADD COLUMN IF NOT EXISTS source_id TEXT,
ADD COLUMN IF NOT EXISTS source_url TEXT;

-- Create index for source provider lookups
CREATE INDEX IF NOT EXISTS idx_recipes_source_provider ON public.recipes(source_provider);

-- Update existing recipes to have 'user' as source provider
UPDATE public.recipes
SET source_provider = 'user'
WHERE source_provider IS NULL;

-- Add comment for documentation
COMMENT ON COLUMN public.recipes.source_provider IS 'Source of recipe: user, spoonacular, edamam, themealdb';
COMMENT ON COLUMN public.recipes.source_id IS 'External recipe ID from the source provider';
COMMENT ON COLUMN public.recipes.source_url IS 'Original URL of the recipe if from external source';

