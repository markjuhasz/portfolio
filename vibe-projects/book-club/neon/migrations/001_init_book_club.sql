-- Neon-compatible schema for Book Club (no Supabase Auth references)
-- Run via Neon MCP: run_sql_transaction with projectId "autumn-flower-40195146"

create extension if not exists "pgcrypto";

create type public.user_role as enum ('owner', 'admin', 'member');
create type public.cycle_status as enum ('upcoming', 'active', 'completed', 'archived');
create type public.milestone_type as enum ('deadline', 'event', 'book_vote');
create type public.milestone_state as enum ('scheduled', 'unset', 'completed');
create type public.poll_type as enum ('book_vote', 'event_date_vote', 'host_selection');
create type public.poll_status as enum ('draft', 'open', 'closed', 'finalized');

create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  display_name text not null,
  email text not null unique,
  avatar_url text,
  role public.user_role not null default 'member',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.club_settings (
  id uuid primary key default gen_random_uuid(),
  club_name text not null default 'The Bookclub',
  default_timezone text not null default 'UTC',
  timeline_view_months integer not null default 2 check (timeline_view_months = 2),
  allow_google_oauth boolean not null default true,
  allow_email_auth boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.books (
  id uuid primary key default gen_random_uuid(),
  google_books_id text unique,
  title text not null,
  subtitle text,
  authors jsonb not null default '[]'::jsonb,
  publisher text,
  published_date text,
  description text not null default '',
  page_count integer,
  categories jsonb not null default '[]'::jsonb,
  thumbnail_url text,
  preview_link text,
  info_link text,
  isbn_10 text,
  isbn_13 text,
  created_at timestamptz not null default now()
);

create table if not exists public.cycles (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  start_date timestamptz not null,
  end_date timestamptz not null,
  status public.cycle_status not null default 'upcoming',
  winning_book_id uuid references public.books (id) on delete set null,
  host_user_id uuid references public.profiles (id) on delete set null,
  theme text,
  location_text text,
  notes text,
  created_at timestamptz not null default now(),
  constraint cycle_dates_valid check (end_date > start_date)
);

create table if not exists public.polls (
  id uuid primary key default gen_random_uuid(),
  cycle_id uuid not null references public.cycles (id) on delete cascade,
  type public.poll_type not null,
  title text not null,
  status public.poll_status not null default 'draft',
  opens_at timestamptz not null,
  closes_at timestamptz not null,
  result_option_id uuid,
  created_at timestamptz not null default now(),
  constraint poll_window_valid check (closes_at >= opens_at)
);

create table if not exists public.poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.polls (id) on delete cascade,
  label text not null,
  book_id uuid references public.books (id) on delete set null,
  event_date timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.polls
  add constraint polls_result_option_fkey
  foreign key (result_option_id) references public.poll_options (id) on delete set null;

create table if not exists public.milestones (
  id uuid primary key default gen_random_uuid(),
  cycle_id uuid not null references public.cycles (id) on delete cascade,
  type public.milestone_type not null,
  title text not null,
  description text not null default '',
  milestone_date timestamptz,
  sort_order integer not null,
  display_state public.milestone_state not null default 'scheduled',
  related_poll_id uuid references public.polls (id) on delete set null,
  related_book_id uuid references public.books (id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.book_suggestions (
  id uuid primary key default gen_random_uuid(),
  cycle_id uuid not null references public.cycles (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  suggested_by_user_id uuid not null references public.profiles (id) on delete cascade,
  note text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.votes (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.polls (id) on delete cascade,
  option_id uuid not null references public.poll_options (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (poll_id, user_id)
);

create table if not exists public.deadline_history (
  id uuid primary key default gen_random_uuid(),
  cycle_id uuid not null references public.cycles (id) on delete cascade,
  old_date timestamptz,
  new_date timestamptz not null,
  changed_by_user_id uuid not null references public.profiles (id) on delete cascade,
  reason text,
  created_at timestamptz not null default now()
);

create table if not exists public.event_details (
  id uuid primary key default gen_random_uuid(),
  cycle_id uuid not null unique references public.cycles (id) on delete cascade,
  host_user_id uuid references public.profiles (id) on delete set null,
  theme text,
  location_text text,
  location_url text,
  meeting_date timestamptz,
  finalized_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists cycles_status_start_idx on public.cycles (status, start_date);
create index if not exists milestones_cycle_date_idx on public.milestones (cycle_id, milestone_date);
create index if not exists polls_cycle_type_status_idx on public.polls (cycle_id, type, status);
create index if not exists votes_poll_user_idx on public.votes (poll_id, user_id);
create index if not exists books_google_books_id_idx on public.books (google_books_id);
