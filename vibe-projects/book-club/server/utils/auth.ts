import { createHmac, randomBytes, pbkdf2Sync, timingSafeEqual } from 'node:crypto';

const SESSION_COOKIE = 'bookclub_session';
const SALT_LEN = 16;
const HASH_ITERATIONS = 100000;
const HASH_KEYLEN = 64;
const SESSION_MAX_AGE = 60 * 60 * 24 * 7; // 7 days

export function generateSalt(): string {
  return randomBytes(SALT_LEN).toString('hex');
}

export function hashPassword(password: string, salt: string): string {
  return pbkdf2Sync(password, salt, HASH_ITERATIONS, HASH_KEYLEN, 'sha256').toString('hex');
}

export function verifyPassword(password: string, salt: string, storedHash: string): boolean {
  const hash = hashPassword(password, salt);
  if (hash.length !== storedHash.length) return false;
  try {
    return timingSafeEqual(Buffer.from(hash), Buffer.from(storedHash));
  } catch {
    return false;
  }
}

function sign(payload: string, secret: string): string {
  return createHmac('sha256', secret).update(payload).digest('hex');
}

export function setSessionCookie(event: any, profileId: string, userId: string) {
  const config = useRuntimeConfig();
  const payload = JSON.stringify({ profileId, userId, exp: Date.now() + SESSION_MAX_AGE * 1000 });
  const encoded = Buffer.from(payload).toString('base64url');
  const sig = sign(encoded, config.sessionSecret);
  const value = `${encoded}.${sig}`;
  setCookie(event, SESSION_COOKIE, value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: SESSION_MAX_AGE,
    path: '/',
  });
}

export function clearSessionCookie(event: any) {
  deleteCookie(event, SESSION_COOKIE, { path: '/' });
}

export function getSessionFromCookie(event: any): { profileId: string; userId: string } | null {
  const config = useRuntimeConfig();
  const raw = getCookie(event, SESSION_COOKIE);
  if (!raw || !config.sessionSecret) return null;
  const [encoded, sig] = raw.split('.');
  if (!encoded || !sig || sign(encoded, config.sessionSecret) !== sig) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString());
    if (payload.exp && payload.exp < Date.now()) return null;
    if (payload.profileId && payload.userId) return { profileId: payload.profileId, userId: payload.userId };
  } catch {
    return null;
  }
  return null;
}
