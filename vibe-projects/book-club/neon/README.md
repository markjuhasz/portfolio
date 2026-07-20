# Neon (book club project)

The **book club** Neon project is connected via Cursor’s Neon MCP. Schema is in `neon/migrations/001_init_book_club.sql` and has been applied to the project.

## Project

- **Project ID:** `autumn-flower-40195146`
- **Name:** book club
- **Region:** aws-eu-central-1
- **Database:** neondb

## Connection string

1. In Cursor, use the **Neon MCP** tool **get_connection_string** with `projectId: "autumn-flower-40195146"`.
2. Copy the URI and add it to your `.env`:
   ```env
   DATABASE_URL=postgresql://neondb_owner:****@ep-xxxx.neon.tech/neondb?sslmode=require
   ```
3. Restart the dev server so Nuxt picks up the new env.

## Using Neon in the app

- **Server:** `server/utils/neon.ts` exports `useNeon()`. It returns a Neon SQL client when `DATABASE_URL` is set, otherwise `null`.
- **Data layer:** When `DATABASE_URL` is set, **all** timeline, book, poll, vote, suggestion, and archive reads/writes go through `server/utils/neon-data.ts` (Neon). When not set, the app uses `server/utils/mock-data.ts`.
- **APIs:** Timeline (current + by cycle), book by id, poll by id, poll results, votes (POST), finalize poll, suggest book, past timelines, admin users — all prefer Neon when available.
- **Auth:** Register, login, and session already use Neon when `DATABASE_URL` is set. Apply `neon/migrations/003_add_profiles_slug.sql` so profiles have a `slug` column (used by auth and by vote/suggestion user resolution).

## Schema (Neon)

Tables: `profiles`, `club_settings`, `books`, `cycles`, `polls`, `poll_options`, `milestones`, `book_suggestions`, `votes`, `deadline_history`, `event_details`.  
`profiles.id` is a plain UUID (no FK to auth); you can later link it to your auth provider.

## Auth (username + password, no email)

- **Sign up:** Creates a `profiles` row (slug = username, display_name = username) and a `users` row (username, hashed password, salt). Session cookie is set.
- **Log in:** Verifies username/password against `users`, sets session cookie.
- **Session:** Stored in httpOnly cookie; `/api/auth/session` returns the current profile.
- Seeded profiles (Mara, Istvan, Iris) are for **display/timeline** only; they have no `users` row. Use **Sign up** on the login page to create an account and log in.

## MCP commands

- **list_projects** – find project ID
- **get_connection_string** – get URI for `.env`
- **run_sql** / **run_sql_transaction** – run SQL against the project
- **get_database_tables** – list tables
