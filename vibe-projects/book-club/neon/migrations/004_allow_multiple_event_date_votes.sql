-- Allow multiple event-date selections per user while keeping book votes single-choice in app logic.
-- Apply via Neon MCP on the same database as the app.

alter table public.votes
  drop constraint if exists votes_poll_id_user_id_key;

alter table public.votes
  add constraint votes_poll_id_user_id_option_id_key
  unique (poll_id, user_id, option_id);

drop index if exists public.votes_poll_user_idx;
create index if not exists votes_poll_user_idx on public.votes (poll_id, user_id);

