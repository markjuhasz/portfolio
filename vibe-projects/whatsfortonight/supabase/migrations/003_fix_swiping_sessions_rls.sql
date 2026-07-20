-- Migration: Fix RLS policies to allow INSERTs
-- The original policies were missing WITH CHECK clauses which are required for INSERT operations

-- Fix swiping_sessions policy
DROP POLICY IF EXISTS "Session creators can manage sessions" ON public.swiping_sessions;
CREATE POLICY "Session creators can manage sessions" ON public.swiping_sessions
  FOR ALL USING (auth.uid() = created_by)
  WITH CHECK (auth.uid() = created_by);

-- Fix recipe_likes policy
DROP POLICY IF EXISTS "Users can manage own likes" ON public.recipe_likes;
CREATE POLICY "Users can manage own likes" ON public.recipe_likes
  FOR ALL USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Fix recipe_ratings policy
DROP POLICY IF EXISTS "Users can manage own ratings" ON public.recipe_ratings;
CREATE POLICY "Users can manage own ratings" ON public.recipe_ratings
  FOR ALL USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Fix fridge_items policy
DROP POLICY IF EXISTS "Users can manage own fridge" ON public.fridge_items;
CREATE POLICY "Users can manage own fridge" ON public.fridge_items
  FOR ALL USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Fix meal_plans policy
DROP POLICY IF EXISTS "Users can manage own meal plans" ON public.meal_plans;
CREATE POLICY "Users can manage own meal plans" ON public.meal_plans
  FOR ALL USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Fix session_swipes policy
DROP POLICY IF EXISTS "Participants can manage own swipes" ON public.session_swipes;
CREATE POLICY "Participants can manage own swipes" ON public.session_swipes
  FOR ALL USING (
    auth.uid() = user_id AND
    EXISTS (
      SELECT 1 FROM public.session_participants
      WHERE session_id = session_swipes.session_id
      AND user_id = auth.uid()
    )
  )
  WITH CHECK (
    auth.uid() = user_id AND
    EXISTS (
      SELECT 1 FROM public.session_participants
      WHERE session_id = session_swipes.session_id
      AND user_id = auth.uid()
    )
  );

