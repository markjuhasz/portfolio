import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { DELETE } from '@/app/api/shopping-list/route';
import { getSessionUser } from '@/lib/auth/session';
import { sql } from '@/lib/db';

vi.mock('@/lib/auth/session', () => ({
  getSessionUser: vi.fn(),
}));

vi.mock('@/lib/db', () => ({
  sql: vi.fn(),
}));

const mockedGetSessionUser = vi.mocked(getSessionUser);
const mockedSql = vi.mocked(sql);

describe('DELETE /api/shopping-list', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedGetSessionUser.mockResolvedValue({ id: 'user-1' } as never);
  });

  it('deletes checked-only items in selected list scope', async () => {
    mockedSql.mockImplementation(async (strings: TemplateStringsArray) => {
      const query = strings.join(' ');
      if (query.includes('SELECT id FROM public.shopping_lists')) {
        return [{ id: 'list-1' }];
      }
      if (query.includes('DELETE FROM public.shopping_list')) {
        return [{ id: 'a' }, { id: 'b' }];
      }
      return [];
    });

    const req = new NextRequest(
      'http://localhost/api/shopping-list?scope=checked_only&list_id=11111111-1111-4111-8111-111111111111',
      { method: 'DELETE' }
    );

    const res = await DELETE(req);
    const payload = await res.json();

    expect(res.status).toBe(200);
    expect(payload.deleted).toBe(2);
  });

  it('returns 404 for unknown list in scoped delete', async () => {
    mockedSql.mockImplementation(async (strings: TemplateStringsArray) => {
      const query = strings.join(' ');
      if (query.includes('SELECT id FROM public.shopping_lists')) {
        return [];
      }
      return [];
    });

    const req = new NextRequest(
      'http://localhost/api/shopping-list?scope=all&list_id=11111111-1111-4111-8111-111111111111',
      { method: 'DELETE' }
    );

    const res = await DELETE(req);
    const payload = await res.json();

    expect(res.status).toBe(404);
    expect(payload.error).toBe('List not found');
  });
});
