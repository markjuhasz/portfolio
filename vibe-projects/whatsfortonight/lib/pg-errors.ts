/** PostgreSQL: undefined_table */
export function isPostgresUndefinedTable(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: string }).code === '42P01'
  );
}

export const PANTRY_MIGRATION_HINT =
  'Apply SQL from supabase/migrations/009_pantry_module.sql then 010_migrate_shelf_to_pantry.sql in the Neon SQL Editor (same database as DATABASE_URL).';
