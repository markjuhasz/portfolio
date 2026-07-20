import { z } from 'zod';
import { verifyPassword, setSessionCookie } from '../../utils/auth';
import { useNeon } from '../../utils/neon';

const schema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

export default defineEventHandler(async event => {
  const body = await readBody(event);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Username and password required',
    });
  }

  const { username, password } = parsed.data;
  const sql = useNeon();
  if (!sql) {
    throw createError({
      statusCode: 503,
      statusMessage: 'Auth requires database. Set DATABASE_URL.',
    });
  }

  const rows = await sql`
    select u.id as user_id, u.password_hash, u.salt, u.profile_id,
           p.slug as profile_slug, p.display_name, p.email, p.role
    from public.users u
    join public.profiles p on p.id = u.profile_id
    where u.username = ${username}
  `;
  if (rows.length === 0) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Invalid username or password',
    });
  }

  const row = rows[0] as any;
  const valid = verifyPassword(password, row.salt || '', row.password_hash);
  if (!valid) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Invalid username or password',
    });
  }

  setSessionCookie(event, row.profile_id, row.user_id);

  return {
    ok: true,
    profile: {
      id: row.profile_slug || row.profile_id,
      displayName: row.display_name,
      email: row.email,
      role: row.role,
    },
  };
});
