create extension if not exists "pgcrypto";

create type public.user_role as enum ('owner', 'admin', 'member');
create type public.cycle_status as enum ('upcoming', 'active', 'completed', 'archived');
create type public.milestone_type as enum ('deadline', 'event', 'book_vote');
create type public.milestone_state as enum ('scheduled', 'unset', 'completed');
create type public.poll_type as enum ('book_vote', 'event_date_vote', 'host_selection');
create type public.poll_status as enum ('draft', 'open', 'closed', 'finalized');

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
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

alter table public.profiles enable row level security;
alter table public.club_settings enable row level security;
alter table public.books enable row level security;
alter table public.cycles enable row level security;
alter table public.polls enable row level security;
alter table public.poll_options enable row level security;
alter table public.milestones enable row level security;
alter table public.book_suggestions enable row level security;
alter table public.votes enable row level security;
alter table public.deadline_history enable row level security;
alter table public.event_details enable row level security;

create or replace function public.is_admin_user()
returns boolean
language sql
stable
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role in ('owner', 'admin')
      and is_active = true
  );
$$;

create policy "members_can_read_profiles"
  on public.profiles for select
  to authenticated
  using (true);

create policy "admins_manage_profiles"
  on public.profiles for all
  to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

create policy "members_read_club_settings"
  on public.club_settings for select
  to authenticated
  using (true);

create policy "admins_manage_club_settings"
  on public.club_settings for all
  to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

create policy "members_read_books"
  on public.books for select
  to authenticated
  using (true);

create policy "admins_manage_books"
  on public.books for all
  to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

create policy "members_read_cycles"
  on public.cycles for select
  to authenticated
  using (true);

create policy "admins_manage_cycles"
  on public.cycles for all
  to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

create policy "members_read_polls"
  on public.polls for select
  to authenticated
  using (true);

create policy "admins_manage_polls"
  on public.polls for all
  to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

create policy "members_read_poll_options"
  on public.poll_options for select
  to authenticated
  using (true);

create policy "admins_manage_poll_options"
  on public.poll_options for all
  to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

create policy "members_read_milestones"
  on public.milestones for select
  to authenticated
  using (true);

create policy "admins_manage_milestones"
  on public.milestones for all
  to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

create policy "members_read_book_suggestions"
  on public.book_suggestions for select
  to authenticated
  using (true);

create policy "members_insert_own_book_suggestions"
  on public.book_suggestions for insert
  to authenticated
  with check (suggested_by_user_id = auth.uid());

create policy "admins_manage_book_suggestions"
  on public.book_suggestions for all
  to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

create policy "members_read_votes"
  on public.votes for select
  to authenticated
  using (true);

create policy "members_cast_own_votes"
  on public.votes for insert
  to authenticated
  with check (user_id = auth.uid());

create policy "members_update_own_votes"
  on public.votes for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "admins_manage_votes"
  on public.votes for all
  to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

create policy "members_read_deadline_history"
  on public.deadline_history for select
  to authenticated
  using (true);

create policy "admins_manage_deadline_history"
  on public.deadline_history for all
  to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

create policy "members_read_event_details"
  on public.event_details for select
  to authenticated
  using (true);

create policy "admins_manage_event_details"
  on public.event_details for all
  to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());
