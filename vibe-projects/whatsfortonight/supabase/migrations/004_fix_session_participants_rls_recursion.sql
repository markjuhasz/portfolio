-- Migration: Fix infinite recursion in session_participants RLS policy
-- The original policy queried session_participants within its own policy check, causing infinite recursion
-- Also fixes circular dependency between swiping_sessions and session_participants policies

-- Create a SECURITY DEFINER function to check session ownership without triggering RLS recursion
CREATE OR REPLACE FUNCTION public.is_session_creator(session_id_param UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.swiping_sessions
    WHERE id = session_id_param
    AND created_by = auth.uid()
  );
END;
$$;

-- Drop the problematic policy
DROP POLICY IF EXISTS "Participants can view session participants" ON public.session_participants;

-- Create a new policy that avoids circular dependency:
-- 1. Users can view their own participation records
-- 2. Session creators can view all participants in their sessions (using function that bypasses RLS)
CREATE POLICY "Participants can view session participants" ON public.session_participants
  FOR SELECT USING (
    -- Users can see their own participation
    user_id = auth.uid()
    OR
    -- Session creators can see all participants (using function that bypasses RLS to prevent recursion)
    public.is_session_creator(session_id)
  );

