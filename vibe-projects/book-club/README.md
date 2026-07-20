# The Bookclub

Single-book-club website built with Nuxt 3 and a Supabase-ready backend structure.

## Stack

- Nuxt 3 + Vue 3 + TypeScript
- Nuxt server routes for API contracts
- Supabase-ready PostgreSQL schema in `supabase/migrations`
- Google Books API integration through server-side search proxy

## Features in this scaffold

- Bookmark timeline with blue progress fill and persistent milestone cards
- Mobile vertical timeline fallback
- Join page ready for email/password and Google OAuth wiring
- Book vote panel with suggestion modal and Google Books search endpoint
- Book detail page with vote history and suggestion notes
- Admin dashboard and cycle editor
- Archive listing for past cycles

## Local development

```bash
npm install
npm run dev
```

## Environment variables

Copy `.env.example` to `.env` and fill in:

- `NUXT_PUBLIC_SITE_URL`
- `NUXT_PUBLIC_SUPABASE_URL`
- `NUXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `GOOGLE_BOOKS_API_KEY` (or `NUXT_GOOGLE_BOOKS_API_KEY`) – for live book search. If missing, the app uses mock results only.

**Checking book search:** The `/api/books/search?q=...` endpoint returns `source: 'google-books'` when the API key is set and used, or `source: 'mock'` when falling back to mock data. Open DevTools → Network, search for a book, and inspect the search response to confirm. Supabase is not required for book search; it’s only used for auth and persistence.

## Supabase setup

1. Create a Supabase project.
2. Run the SQL migration in `supabase/migrations/20260309193000_init_book_club.sql`.
3. Enable Email and Google providers in Supabase Auth.
4. Add callback URLs for local and deployed environments.
5. Replace the mock mode server handlers with Supabase inserts/updates where noted in endpoint responses.

For step-by-step Supabase wiring and **free database alternatives with Cursor MCP** (e.g. Neon, Turso), see **[docs/DATABASE_INTEGRATION.md](docs/DATABASE_INTEGRATION.md)**.

## Deployment

### Vercel

1. Import the project into Vercel.
2. Set the environment variables from `.env.example`.
3. Deploy with the default Nuxt build command.

### Netlify

1. Create a new site from this repo/folder.
2. Set the same environment variables.
3. Use the standard Nuxt build command and Nitro output.

## Validation

Production build currently passes with:

```bash
npm run build
```
