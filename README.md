# Portfolio (Next.js 16)

Personal portfolio: static-first Next.js App Router site styled after [Claude Code](https://claude.com/product/claude-code), with navigation inspired by [Billy Sweeney](https://billysweeney.com/).

## Stack

- Next.js **16.2.6** (pinned)
- React **19.2.6** (pinned)
- TypeScript, Tailwind CSS 4
- Optional case-study password gate (`jose` signed cookie)

## Placeholder visuals (Claude)

Pictograms play **Lottie JSON** from `public/lottie/` (Anthropic Sanity exports). While each file loads, the matching SVG from `cdn.sanity.io` shows as a fallback. Re-download with `scripts/download-lotties.ps1` if files are missing. Vibe-coding screenshots still load from `cdn.prod.website-files.com`.

## Development

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Environment

Copy `.env.example` to `.env.local`:

| Variable | Default | Description |
|----------|---------|-------------|
| `ENABLE_CASE_STUDIES_AUTH` | `false` | Set `true` to password-protect `/case-studies/*` |
| `CASE_STUDIES_PASSWORD` | — | Required when auth is enabled |
| `CASE_STUDIES_SECRET` | — | 32+ character signing secret when auth is enabled |

Auth is enforced in `app/case-studies/(protected)/layout.tsx` (server). Middleware only redirects for UX when auth is on—not the sole boundary.

## Deploy (Vercel)

1. Import repo; set **Node.js 22.x**.
2. Add env vars in the Vercel dashboard (never commit secrets).
3. Replace `public/cv.pdf` and `public/images/portrait.svg` with real assets before launch.

Optional: [Vercel Password Protection](https://vercel.com/docs/deployment-protection/methods-to-protect-deployments/password-protection) for preview deployments (Pro).

## Security maintenance

After [Vercel security advisories](https://vercel.com/changelog/next-js-may-2026-security-release), upgrade within 48 hours:

```bash
npm install next@16.2.6 react@19.2.6 react-dom@19.2.6 --save-exact
npm run build
```

Pre-deploy checklist:

- `next` >= 16.2.6
- `react` / `react-dom` >= 19.2.6
- `npm audit --audit-level=high`

## Robots / indexing

- `/case-studies/` and `/projects/` are `Disallow` in `robots.ts` and carry `noindex` metadata.
- Home page sections remain indexable.

## Scripts

```bash
npm run build
npm run start
npm run lint
```
