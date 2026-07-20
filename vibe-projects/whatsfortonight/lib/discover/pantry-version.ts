import { sql } from '@/lib/db';

export async function getUserPantryVersion(userId: string): Promise<number> {
  const rows = await sql`
    SELECT pantry_version
    FROM public.user_storage_versions
    WHERE user_id = ${userId}::uuid
    LIMIT 1
  `;
  const version = Number((rows[0] as { pantry_version?: number } | undefined)?.pantry_version ?? 1);
  if (!Number.isFinite(version) || version < 1) return 1;
  return Math.floor(version);
}

export async function bumpUserPantryVersion(userId: string): Promise<number> {
  const rows = await sql`
    INSERT INTO public.user_storage_versions (user_id, pantry_version, updated_at)
    VALUES (${userId}::uuid, 2, NOW())
    ON CONFLICT (user_id)
    DO UPDATE SET
      pantry_version = public.user_storage_versions.pantry_version + 1,
      updated_at = NOW()
    RETURNING pantry_version
  `;
  const version = Number((rows[0] as { pantry_version?: number } | undefined)?.pantry_version ?? 1);
  if (!Number.isFinite(version) || version < 1) return 1;
  return Math.floor(version);
}
