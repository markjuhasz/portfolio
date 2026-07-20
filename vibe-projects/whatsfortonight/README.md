# What's For Tonight - Cookbook Website

A mobile-first cookbook website that transforms unstructured recipe text into structured, scalable recipe data using Groq API and stores it in [Neon](https://neon.tech) PostgreSQL.

## Features

- **Recipe Input**: Paste recipe text or URL to automatically extract and structure recipe data
- **Recipe Search**: Search recipes from both local database and external APIs (TheMealDB, Recipe Puppy, DummyJSON - all FREE, no API keys required! Plus optional: Spoonacular, Edamam)
- **Recipe Import**: Import recipes from external APIs with one click
- **My Recipes**: View your uploaded recipes and liked recipes in one place
- **Uploader Attribution**: See who uploaded each recipe
- **Portion Scaling**: Dynamically adjust ingredient quantities and instruction text based on serving size
- **Mobile-First Design**: Optimized for mobile devices with tabbed interface
- **Interactive Instructions**: Check off steps as you cook, with visual feedback
- **Metric Units**: All recipes use metric units by default

## Tech Stack

- **Framework**: Next.js 16+ (App Router)
- **Database**: Neon (PostgreSQL with JSONB); auth is email/password with signed HTTP-only cookies (`AUTH_SECRET`)
- **AI Processing**: Groq API
- **Styling**: Tailwind CSS
- **Type Safety**: TypeScript

## Setup

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Set up environment variables**:
   Create a `.env.local` file in the root directory:
   ```env
   GROQ_API_KEY=your_groq_api_key
   DATABASE_URL=postgresql://user:password@host/db?sslmode=require
   AUTH_SECRET=at_least_32_characters_long_random_string

   # Optional: Vercel Blob (recipe image uploads from the app)
   # BLOB_READ_WRITE_TOKEN=...

   # Optional: External Recipe APIs
   # FREE APIs (no keys required - work out of the box!):
   # - TheMealDB: Free recipe database
   # - Recipe Puppy: Free recipe search (1M+ recipes)
   # - DummyJSON: Free test recipe data
   # 
   # Optional paid APIs (add keys for more recipes):
   # SPOONACULAR_API_KEY=your_spoonacular_api_key  # Get free key at https://spoonacular.com/food-api (150 requests/day)
   # EDAMAM_APP_ID=your_edamam_app_id              # Get free keys at https://developer.edamam.com/ (5 req/min, 5k/month)
   # EDAMAM_APP_KEY=your_edamam_app_key
  # API_NINJAS_API_KEY=your_api_ninjas_api_key   # Recipe + nutrition + OCR endpoints
   ```

3. **Database setup**:
   Apply the SQL in `supabase/migrations/` to your Neon database (order by filename). The app uses `DATABASE_URL` with the Neon serverless driver. Tables include `recipes`, `recipe_likes`, `recipe_ratings`, `user_profiles`, `meal_plans`, `shelf_items`, `shopping_list`, swiping tables, and `auth.users` (email/password accounts).

   **Pantry, barcode cache, multi-store products, and retailer catalog** (run after `008_create_auth_users.sql`): `009_pantry_module.sql` through `015_retailer_catalog_aldi.sql` (see `scripts/apply-pantry-related-migrations.mjs` for the ordered list). Migration `012` switches `store_products` to a composite primary key `(store_id, ean)` and adds `store_product_store_id` on `pantry_items`. Migration `015` adds URL-keyed retailer ingestion tables (`store_products_raw`, `retailer_catalog_*`) alongside the existing barcoded `store_products` table.

   To apply those migrations using your local `.env.local` `DATABASE_URL`:

   ```bash
   npm run db:apply-pantry-migrations
   ```

   If your database was already migrated through `012` and the full script fails on `012`, apply only the retailer-catalog migration with:

   ```bash
   npm run db:apply-015
   ```

4. **Run the development server**:
   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000) in your browser.

## Aldi Hungary ingestion pipeline

Internal MVP tooling to seed a **Budapest catalog snapshot** from the public Aldi Hungary storefront (`https://shop.aldi.hu`), normalize rows into Neon, optionally match **Open Food Facts** barcodes, and map products to `ingredients` for planning. **Prices and availability are snapshot data only**, not real-time stock truth.

**Politeness:** scripts use a clear `User-Agent`, 2–5s jitter between requests, low concurrency, and backoff on errors. Do not bypass bot protections or scrape behind login.

**Disable live scraping** (use DB-only steps, CSV review, or manual `import-products`):

```env
RETAIL_SCRAPE_ENABLED=false
# or skip storefront fetches but keep DB work:
RETAIL_SCRAPE_PROVIDER=csv
```

Optional: `RETAIL_FETCH_USER_AGENT`, `RETAIL_FETCH_MIN_GAP_MS`, `RETAIL_FETCH_MAX_GAP_MS`.

**Bridge high-confidence OFF matches** into the legacy barcoded `store_products` table for the seeded Aldi store:

```env
ALDI_OFF_BRIDGE_TO_STORE_PRODUCTS=true
```

**Commands** (require `DATABASE_URL` in `.env.local`):

| Script | npm command |
|--------|-------------|
| Discover category links → `retailer_discovered_categories` + `output/aldi_categories.json` | `npm run aldi:discover` |
| Listing pages → `output/aldi_product_urls.json` | `npm run aldi:fetch-categories` |
| Product PDPs → raw + normalized tables | `npm run aldi:fetch-products` |
| OFF barcode + fuzzy match | `npm run aldi:match-off` |
| Heuristic ingredient mapping | `npm run aldi:map-ingredients` |
| Export rows needing review | `npm run aldi:export-unmatched` |
| Import reviewed CSV | `npm run aldi:import-reviewed` |
| Full pipeline + summary + `output/aldi_products_snapshot.csv` | `npm run aldi:run` |
| CSV snapshot only | `npm run aldi:snapshot` |

CLI flags (see scripts): `--limit=N`, `--category=slug`, `--products-only`, `--refresh-prices` (reserved for future use), `--dry-run`.

Selectors live in `scripts/aldi/selectors.ts`; adjust after inspecting saved HTML in `store_products_raw` if the storefront DOM changes.

## Recipe corpus ingestion pipeline

Use this operator CLI to build a local recipe corpus from the configured recipe APIs. It imports complete public recipes into `public.recipes` with `user_id = null`, keeps `external_recipe_facets` updated for discovery, stores only remote image URLs, and records run/item state in `recipe_ingestion_runs` and `recipe_ingestion_items` so failures do not lose progress.

Before running it, apply the latest migrations, including `032_recipe_ingestion_pipeline.sql`:

```bash
npm run db:apply-032
```

Then start with a dry run:

```bash
npm run recipes:import-corpus -- --dry-run --limit 20
```

Run the first local corpus import:

```bash
npm run recipes:import-corpus -- --limit 2000
```

Useful controls:

```bash
# Restrict to one provider/query while testing provider behavior
npm run recipes:import-corpus -- --provider spoonacular --query "chicken dinner" --limit 50

# Resume a known run from its last stored query/offset
npm run recipes:import-corpus -- --run-id <run_uuid> --resume --limit 2000

# Enable API Ninjas nutrition enrichment when the key is configured
npm run recipes:import-corpus -- --limit 2000 --enrich-nutrition
```

The CLI prints progress JSON after each batch with discovered, inserted, duplicate, skipped, failed, and remaining counts. Duplicate checks run before detail fetch/parse work by looking at provider IDs, source URLs, normalized titles, current run items, and the DB unique source guard; facet writes are idempotent.

## Usage

1. **Search Recipes**:
   - Home page includes a search bar to find recipes
   - Search combines local recipes and external API results
   - Click "Import" on external recipes to add them to your collection

2. **Add a Recipe**:
   - Navigate to `/recipes/new`
   - Paste recipe text or a recipe URL
   - Click "Process Recipe" to extract structured data
   - Review and edit the preview
   - Save to add to your collection

3. **View Your Recipes**:
   - Navigate to `/my-recipes` to see your uploaded and liked recipes
   - Use tabs to filter between "My Uploads" and "Liked Recipes"

4. **View All Recipes**:
   - Home page shows all recipes with search functionality
   - Each recipe card shows who uploaded it
   - Click on a recipe to view details

5. **Cook with a Recipe**:
   - Adjust portion size using the +/- buttons
   - Switch between Ingredients and Instructions tabs
   - Check off instruction steps as you complete them
   - Quantities automatically update when you change portion size

## Project Structure

```
├── app/
│   ├── api/recipes/process/    # Groq processing endpoint
│   ├── recipes/
│   │   ├── new/                # Recipe input page
│   │   └── [id]/               # Recipe detail page
│   └── page.tsx                # Home page
├── components/
│   ├── IngredientsList.tsx
│   ├── InstructionsList.tsx
│   ├── PortionAdjuster.tsx
│   ├── RecipeCard.tsx
│   ├── RecipeDetail.tsx
│   └── RecipeTabs.tsx
├── lib/
│   ├── auth/                   # Session cookies + password helpers
│   ├── db.ts                   # Neon serverless SQL client
│   ├── groq/                   # Groq client
│   ├── types/                  # TypeScript types
│   └── utils/                  # Utility functions
└── supabase/migrations/        # SQL migrations (run on Neon)
```

## Environment Variables

### Required
- `GROQ_API_KEY` - Your Groq API key
- `DATABASE_URL` - Neon PostgreSQL connection string (pooled URL recommended for serverless)
- `AUTH_SECRET` - At least 32 characters; used to sign session cookies

### Optional (External Recipe APIs)
The app works with **FREE APIs** (no API keys required) by default:
- **TheMealDB** - Free recipe database with detailed recipes
- **Recipe Puppy** - Free recipe search (1M+ recipes, ingredient-based search)
- **DummyJSON** - Free test recipe data for development/testing

For additional recipe sources, you can optionally add:

- `SPOONACULAR_API_KEY` - Spoonacular API key (optional)
  - Get a free key at https://spoonacular.com/food-api
  - Free tier: 150 requests per day
- `EDAMAM_APP_ID` - Edamam application ID (optional)
- `EDAMAM_APP_KEY` - Edamam application key (optional)
  - Get free keys at https://developer.edamam.com/
  - Free tier: 5 requests per minute, 5,000 requests per month
- `API_NINJAS_API_KEY` - API Ninjas API key (optional)
  - Enables recipe nutrition enrichment, OCR nutrition analysis, and API Ninjas recipe search/import

**Note**: The app prioritizes free APIs first (TheMealDB → Recipe Puppy → DummyJSON), then falls back to paid APIs if API keys are provided.

## Accessibility

**Accessibility is a mandatory requirement for all code in this project.**

- See [ACCESSIBILITY.md](./ACCESSIBILITY.md) for complete guidelines
- All components must follow WCAG 2.1 Level AA standards
- ESLint accessibility rules are enforced (run `npm run lint`)
- Use the component template in `components/.component-template.tsx` when creating new components

## Notes

- The Groq API key is stored in `.env.local` which is gitignored
- Never commit API keys or secrets to version control
- Access control is enforced in API routes and server code (the DB role used by the app bypasses RLS when connected as table owner; do not expose `DATABASE_URL` to the browser)
