import { getSessionFromCookie } from '../../utils/auth';
import { useNeon } from '../../utils/neon';

export default defineEventHandler(async event => {
  const session = getSessionFromCookie(event);
  if (!session) return { profile: null };

  const sql = useNeon();
  if (!sql) return { profile: null };

  const rows = await sql`
    select id, slug, display_name, email, role
    from public.profiles
    where id = ${session.profileId}
  `;
  if (rows.length === 0) return { profile: null };

  const row = rows[0] as any;
  return {
    profile: {
      id: row.id,
      slug: row.slug,
      displayName: row.display_name,
      email: row.email,
      role: row.role,
    },
  };
});
