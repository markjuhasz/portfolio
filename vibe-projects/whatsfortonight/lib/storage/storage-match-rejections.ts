import { sql } from '@/lib/db';
import { isPostgresUndefinedTable } from '@/lib/pg-errors';

const MISSING_TABLE_HINT =
  'Apply supabase/migrations/030_storage_match_rejections.sql (or run Supabase migrations) so storage_match_rejections exists.';

export async function loadStorageMatchRejectedIngredientIds(
  userId: string
): Promise<Set<string>> {
  try {
    const rows = (await sql`
      SELECT ingredient_id::text AS id
      FROM public.storage_match_rejections
      WHERE user_id = ${userId}::uuid
    `) as { id: string }[];
    return new Set(rows.map((r) => r.id));
  } catch (e) {
    if (isPostgresUndefinedTable(e)) {
      console.warn(
        'storage_match_rejections missing; skipping rejected ids.',
        MISSING_TABLE_HINT
      );
      return new Set();
    }
    throw e;
  }
}

export async function insertStorageMatchRejection(
  userId: string,
  ingredientId: string
): Promise<void> {
  try {
    await sql`
      INSERT INTO public.storage_match_rejections (user_id, ingredient_id)
      VALUES (${userId}::uuid, ${ingredientId}::uuid)
      ON CONFLICT (user_id, ingredient_id) DO UPDATE SET rejected_at = NOW()
    `;
  } catch (e) {
    if (isPostgresUndefinedTable(e)) {
      console.warn(
        'storage_match_rejections missing; rejection not persisted.',
        MISSING_TABLE_HINT
      );
      return;
    }
    throw e;
  }
}

export async function deleteStorageMatchRejection(
  userId: string,
  ingredientId: string
): Promise<void> {
  try {
    await sql`
      DELETE FROM public.storage_match_rejections
      WHERE user_id = ${userId}::uuid AND ingredient_id = ${ingredientId}::uuid
    `;
  } catch (e) {
    if (isPostgresUndefinedTable(e)) {
      console.warn(
        'storage_match_rejections missing; delete no-op.',
        MISSING_TABLE_HINT
      );
      return;
    }
    throw e;
  }
}
