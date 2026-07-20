import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getSessionUser } from '@/lib/auth/session';
import { loadUserStorageLines } from '@/lib/storage/load-user-storage';

const BodySchema = z.object({
  q: z.string().max(200).optional().default(''),
  limit: z.number().int().min(1).max(30).optional().default(6),
});

/**
 * Filter pantry + shelf lines by name (substring). Short/empty `q` returns first `limit` rows sorted by label.
 */
export async function POST(request: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const body = await request.json();
    const parsed = BodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid request', details: parsed.error.issues },
        { status: 400 }
      );
    }
    const q = parsed.data.q.trim().toLowerCase();
    const limit = parsed.data.limit;
    const lines = await loadUserStorageLines(user.id);
    const sorted = [...lines].sort((a, b) =>
      a.label.localeCompare(b.label, undefined, { sensitivity: 'base' })
    );
    const filtered =
      q.length < 2
        ? sorted
        : sorted.filter((l) => l.label.toLowerCase().includes(q));
    return NextResponse.json({ items: filtered.slice(0, limit) });
  } catch (e) {
    console.error('pantry/inventory-search:', e);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
