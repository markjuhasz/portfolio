import { z } from 'zod';
import { setSessionCookie } from '../../utils/auth';
import { useNeon } from '../../utils/neon';

const schema = z.object({
  username: z.string().min(2).max(64).regex(/^[a-zA-Z0-9_-]+$/),
  password: z.string().min(8),
});

export default defineEventHandler(async event => {
  const body = await readBody(event);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Invalid input',
      data: { errors: parsed.error.flatten() },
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

  const existing = await sql`select id from public.users where username = ${username}`;
  if (existing.length > 0) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Username already taken.',
    });
  }

  const { generateSalt, hashPassword } = await import('../../utils/auth');
  const salt = generateSalt();
  const passwordHash = hashPassword(password, salt);

  const [profile] = await sql`
    insert into public.profiles (slug, display_name, email, role)
    values (${username}, ${username}, ${username + '@bookclub.local'}, 'member')
    returning id, slug, display_name, email, role
  `;
  if (!profile) throw createError({ statusCode: 500, statusMessage: 'Failed to create profile' });

  const [user] = await sql`
    insert into public.users (username, password_hash, salt, profile_id)
    values (${username}, ${passwordHash}, ${salt}, ${profile.id})
    returning id
  `;
  if (!user) throw createError({ statusCode: 500, statusMessage: 'Failed to create user' });

  setSessionCookie(event, profile.id, user.id);

  return {
    ok: true,
    profile: {
      id: profile.slug || profile.id,
      displayName: profile.display_name,
      email: profile.email,
      role: profile.role,
    },
  };
});
