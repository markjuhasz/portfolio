-- DropIndex (IF EXISTS: this migration is ordered before ResearchEmbedding + HNSW
-- are created in 20260320120000_research_embedding_pgvector; shadow DB replays from
-- scratch and would otherwise fail with "index does not exist".)
DROP INDEX IF EXISTS "ResearchEmbedding_embedding_hnsw_idx";
