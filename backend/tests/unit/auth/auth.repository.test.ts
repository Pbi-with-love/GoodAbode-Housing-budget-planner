import type postgres from 'postgres';
import { AuthRepository } from '../../../src/modules/auth/auth.repository.js';

type SqlMock = ReturnType<typeof vi.fn>;

function fakeSql(result: unknown): postgres.Sql {
  return vi.fn().mockResolvedValue(result) as unknown as postgres.Sql;
}

function text(sql: postgres.Sql): string {
  return ((sql as unknown as SqlMock).mock.calls[0]![0] as string[]).join('?').replace(/\s+/g, ' ');
}

function values(sql: postgres.Sql): unknown[] {
  return (sql as unknown as SqlMock).mock.calls[0]!.slice(1);
}

const storage = { publicUrl: (k: string) => 'https://m.test/' + k } as any;
const hash = 'h'.repeat(64);

describe('AuthRepository', () => {
  it('getSessionForToken returns the user and the renewal flag', async () => {
    const row = {
      id: '550e8400-e29b-41d4-a716-446655440000',
      name: 'John',
      email: 'john@example.com',
      role: 'landlord',
      phone: null,
      created_at: '2025-01-01T00:00:00.000Z',
    };
    const sql = fakeSql([{ ...row, avatar_key: 'avatars/u1/a', needs_renewal: true }]);

    const result = await new AuthRepository(sql, storage).getSessionForToken(hash);

    expect(result).toEqual({
      user: { ...row, avatar_url: 'https://m.test/avatars/u1/a-thumb.webp' },
      needsRenewal: true,
    });
    expect(text(sql)).toContain('u.email, u.role, u.phone, u.avatar_key, u.created_at');
    expect(text(sql)).toContain('s.expires_at > NOW()');
    expect(text(sql)).toContain("s.expires_at < NOW() + INTERVAL '7 days' AS needs_renewal");
    expect(values(sql)).toEqual([hash]);
  });

  it('getSessionForToken returns null when no session matches', async () => {
    const result = await new AuthRepository(fakeSql([]), storage).getSessionForToken(hash);

    expect(result).toBeNull();
  });

  it('renewSession extends a live session to 30 days', async () => {
    const sql = fakeSql([]);

    await new AuthRepository(sql, storage).renewSession(hash);

    expect(text(sql)).toContain("SET expires_at = NOW() + INTERVAL '30 days'");
    expect(text(sql)).toContain('WHERE token_hash = ? AND expires_at > NOW()');
    expect(values(sql)).toEqual([hash]);
  });

  it("deleteUserSessions deletes only that user's sessions", async () => {
    const userId = '550e8400-e29b-41d4-a716-446655440000';
    const sql = fakeSql(Object.assign([], { count: 3 }));

    const result = await new AuthRepository(sql, storage).deleteUserSessions(userId);

    expect(text(sql)).toContain('DELETE FROM auth_sessions WHERE user_id = ?');
    expect(values(sql)).toEqual([userId]);
    expect(result).toBe(3);
  });

  it('deleteExpiredSessions deletes sessions past expiry', async () => {
    const sql = fakeSql(Object.assign([], { count: 3 }));

    const result = await new AuthRepository(sql, storage).deleteExpiredSessions();

    expect(text(sql)).toContain('DELETE FROM auth_sessions WHERE expires_at < NOW()');
    expect(values(sql)).toEqual([]);
    expect(result).toBe(3);
  });
});
