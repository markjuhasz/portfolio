import { neon } from '@neondatabase/serverless';

/**
 * Neon SQL client for the "book club" project.
 * Set DATABASE_URL in .env (from Neon MCP: get_connection_string for project "autumn-flower-40195146").
 * When set, use this in API routes instead of mock data.
 */
export function useNeon() {
  const config = useRuntimeConfig();
  const connectionString = config.databaseUrl;
  if (!connectionString) {
    return null;
  }
  return neon(connectionString);
}
