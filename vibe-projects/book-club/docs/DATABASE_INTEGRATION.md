# Database integration

## Supabase (current schema)

The app has a **Supabase-ready** PostgreSQL schema in `supabase/migrations/20260309193000_init_book_club.sql`. Tables match the app’s types: `profiles`, `books`, `cycles`, `polls`, `poll_options`, `votes`, `book_suggestions`, etc.

### Wiring the app to Supabase

1. **Env**  
   Set in `.env`:
   - `NUXT_PUBLIC_SUPABASE_URL` and `NUXT_PUBLIC_SUPABASE_ANON_KEY` (client)
   - `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (server, for admin/backend)

2. **Server**  
   Replace mock usage with Supabase in:
   - `server/utils/mock-data.ts` → either remove and use Supabase everywhere, or keep for fallback and add a `server/utils/supabase.ts` that returns a server client.
   - `server/api/timeline/[cycleId].get.ts` – load cycle, milestones, books, polls from Supabase (join `cycles`, `polls`, `poll_options`, `books`, `profiles`, `votes`).
   - `server/api/polls/[pollId]/votes.post.ts` – check existing vote (e.g. `votes` where `poll_id` and `user_id`), then insert into `votes` and optionally update `poll_options.vote_count` or derive from `votes`.
   - `server/api/books/suggest.post.ts` – insert into `book_suggestions` and optionally `books` / `poll_options` if the book is new.
   - Other API routes that currently use `getTimelinePayload`, `getPollById`, etc. – switch to Supabase queries.

3. **Auth**  
   Use Supabase Auth for login; store `user.id` (UUID) and pass it as the current user when creating votes/suggestions. Map `auth.users.id` to `profiles.id` (your migration already has `profiles.id` referencing `auth.users`).

4. **Books**  
   For books coming from Google Books search, either:
   - Insert into `books` (by `google_books_id`) and use the DB id in polls/suggestions, or
   - Keep storing `google_books_id` / `thumbnail_url` on suggestions and options and only persist to `books` when a book is chosen or suggested.

### Supabase free tier limits

- **500 MB database**, **1 GB file storage**, **2 GB bandwidth** (then overage or upgrade).
- If you hit limits, consider: reducing stored data, archiving old cycles, or moving to another free DB for read-heavy or high-growth usage.

---

## Free databases with Cursor MCP

If you prefer or need another database, these work well and have **Cursor MCP** integration so you can query and manage data from the editor:

| Service        | Type     | Free tier              | Cursor MCP |
|----------------|----------|------------------------|------------|
| **Neon**       | Postgres | 0.5 GB, serverless     | Yes (e.g. “Neon” / “user-Neon” MCP) |
| **Supabase**   | Postgres | 500 MB DB, auth, storage | Yes (e.g. “user-supabase” MCP) |
| **Turso**      | SQLite   | 9 GB, edge replicas    | Often via MCP / extensions |
| **PlanetScale**| MySQL    | 5 GB, branch-based     | Check Cursor/MCP docs for current support |

### Neon (Postgres) – **configured for this project**

- **Site:** [neon.tech](https://neon.tech)  
- **Free tier:** 0.5 GB storage, serverless Postgres, no credit card for signup.  
- **This repo:** The **“book club”** Neon project is set up via Cursor’s Neon MCP. Schema is in `neon/migrations/001_init_book_club.sql` and has been applied. See **`neon/README.md`** for project ID, how to get the connection string (MCP: `get_connection_string`), and how to use `useNeon()` in server routes.  
- **Env:** Set `DATABASE_URL` in `.env` to the Neon connection string; `server/utils/neon.ts` exposes `useNeon()` for API routes.  
- **Cursor MCP:** Use **run_sql** / **run_sql_transaction** to run SQL, **get_database_tables** to inspect tables.

### Turso (SQLite, edge)

- **Site:** [turso.tech](https://turso.tech)  
- **Free tier:** 9 GB, global replication.  
- **In this app:** You’d define a schema in SQLite (similar to the Postgres one) and use the Turso client in server routes instead of Supabase/Neon.

### Using Cursor MCP with your database

1. Enable the right MCP server in Cursor (e.g. Neon or Supabase).  
2. Connect it to your project (env vars or connection string as required by that MCP).  
3. Use the MCP to run queries, create/migrate tables, and inspect data; keep using your Nuxt server API as the only place that talks to the DB from the app (so the app stays independent of the MCP).

---

## Summary

- **Supabase:** Use the existing migration, set env vars, then replace mock data and API handlers with Supabase client calls and Auth.  
- **If you hit Supabase limits or want an alternative:** **Neon** is a straightforward Postgres option with a free tier and Cursor MCP; **Turso** is a good free SQLite option.  
- **Book covers:** Mock data now uses real Google Books volume IDs where possible; vote cards and selected books use `useBookCoverUrl()` so covers load via the app’s cover proxy when `googleBooksId` is set.
