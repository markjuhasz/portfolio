-- Optional slug for profiles (used by auth as stable id in URLs/session).
-- Existing rows: slug can be backfilled from id::text or left null; new signups set it.

alter table public.profiles
  add column if not exists slug text unique;

create index if not exists profiles_slug_idx on public.profiles (slug) where slug is not null;
