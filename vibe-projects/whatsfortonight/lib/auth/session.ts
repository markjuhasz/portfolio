import { cookies } from 'next/headers';
import { SESSION_COOKIE } from './constants';
import { verifySessionToken, type SessionUser } from './session-token';

export type { SessionUser };

export async function getSessionUser(): Promise<SessionUser | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}
