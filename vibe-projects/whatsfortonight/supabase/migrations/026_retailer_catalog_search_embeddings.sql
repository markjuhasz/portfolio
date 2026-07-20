-- WHA-8: pgvector embeddings on retailer storefront rows for semantic catalog search
-- (Cloudflare @cf/google/embeddinggemma-300m → 768 dims). Run: npm run retailer:backfill-embeddings

CREATE EXTENSION IF NOT EXISTS vector;

ALTER TABLE public.retailer_catalog_products
  ADD COLUMN IF NOT EXISTS search_embedding vector(768),
  ADD COLUMN IF NOT EXISTS embedding_model text,
  ADD COLUMN IF NOT EXISTS embedded_at timestamptz;

COMMENT ON COLUMN public.retailer_catalog_products.search_embedding IS
  'Cosine-space vector for multilingual / synonym-friendly catalog search (WHA-8); NULL until backfill.';

COMMENT ON COLUMN public.retailer_catalog_products.embedding_model IS
  'Workers AI model id used to produce search_embedding (e.g. @cf/google/embeddinggemma-300m).';

-- HNSW for ORDER BY search_embedding <=> query (cosine distance)
CREATE INDEX IF NOT EXISTS idx_retailer_catalog_products_search_embedding_hnsw
  ON public.retailer_catalog_products
  USING hnsw (search_embedding vector_cosine_ops)
  WHERE search_embedding IS NOT NULL;
