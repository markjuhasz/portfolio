import { createRequire } from 'node:module';
import { getDatabaseUrl } from '../config/env';

/**
 * Load Neon via CommonJS require so tsx's tsconfig `paths` ("@/*") does not rewrite
 * scoped packages like `@neondatabase/serverless` (ERR_INVALID_URL_SCHEME on Windows).
 */
const require = createRequire(import.meta.url);
const { neon } = require('@neondatabase/serverless') as typeof import('@neondatabase/serverless');

/**
 * Default tagged-template SQL client (one HTTP request per query; fine for route handlers).
 * For tests or custom connection strings, use {@link createNeonSql}.
 */
export function createNeonSql(connectionString?: string) {
  // Keep Neon tagged template behavior intact (including SQL fragment composition).
  // Wrapping the tag in an async function breaks `${sql`...`}` fragment interpolation.
  return neon(connectionString ?? getDatabaseUrl());
}

export const sql = createNeonSql();
