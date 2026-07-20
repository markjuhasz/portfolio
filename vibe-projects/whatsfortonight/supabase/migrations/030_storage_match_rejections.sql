-- User marked automatic pantry/shelf ↔ recipe ingredient match as wrong; treat line as unmatched until removed.

CREATE TABLE IF NOT EXISTS public.storage_match_rejections (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  ingredient_id UUID NOT NULL,
  rejected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, ingredient_id)
);

CREATE INDEX IF NOT EXISTS idx_storage_match_rejections_user
  ON public.storage_match_rejections (user_id);

COMMENT ON TABLE public.storage_match_rejections IS
  'Recipe ingredient ids the user dismissed as incorrectly matched to storage; storage-match treats them as unmatched (ids align with recipe ingredient rows, not necessarily public.ingredients).';

COMMENT ON COLUMN public.storage_match_rejections.ingredient_id IS
  'Recipe line ingredient id (UUID); same id passed to storage-match.';
