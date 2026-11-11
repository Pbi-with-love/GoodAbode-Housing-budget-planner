import type postgres from 'postgres';
import { UserRepository } from '../../../src/modules/user/user.repository.js';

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

const row = { id: 'u1', name: 'John', email: 'j@example.com', role: 'landlord', phone: null, avatar_url: null, created_at: 'x' };

describe('UserRepository', () => {
  it('createUser inserts and returns the role', async () => {
    const sql = fakeSql([row]);

    const user = await new UserRepository(sql).createUser('John', 'j@example.com', 'hash', 'landlord');

    expect(text(sql)).toContain('INSERT INTO users (id, name, email, password_hash, role)');
    expect(text(sql)).toContain('RETURNING id, name, email, role, phone, NULL AS avatar_url, created_at');
    expect(values(sql)).toEqual(['John', 'j@example.com', 'hash', 'landlord']);
    expect(user.role).toBe('landlord');
  });

  it('getUserCredentials selects the role', async () => {
    const sql = fakeSql([{ ...row, password_hash: 'hash' }]);

    const creds = await new UserRepository(sql).getUserCredentials('j@example.com');

    expect(text(sql)).toContain('SELECT id, name, email, role, phone, NULL AS avatar_url, password_hash, created_at');
    expect(creds?.role).toBe('landlord');
  });

  it('updateAccount sets only the given columns and returns phone', async () => {
    const sql = vi.fn((...args: unknown[]) =>
      Array.isArray(args[0]) && 'raw' in args[0] ? Promise.resolve([row]) : 'SET_FIELDS',
    ) as unknown as postgres.Sql;

    const user = await new UserRepository(sql).updateAccount('u1', { phone: null });

    const calls = (sql as unknown as SqlMock).mock.calls;
    expect(calls[0]![0]).toEqual({ phone: null });
    const query = calls[1]!;
    const t = (query[0] as string[]).join('?').replace(/\s+/g, ' ');
    expect(t).toContain('UPDATE users SET ?, updated_at = NOW() WHERE id = ?');
    expect(t).toContain('RETURNING id, name, email, role, phone, NULL AS avatar_url, created_at');
    expect(query.slice(1)).toEqual(['SET_FIELDS', 'u1']);
    expect(user?.phone).toBeNull();
  });

  it('updateRole updates the role and returns the user', async () => {
    const sql = fakeSql([row]);

    const user = await new UserRepository(sql).updateRole('u1', 'landlord');

    expect(sql).toHaveBeenCalledTimes(1);
    expect(text(sql)).toContain('UPDATE users SET role = ?, updated_at = NOW() WHERE id = ?');
    expect(text(sql)).toContain('RETURNING id, name, email, role, phone, NULL AS avatar_url, created_at');
    expect(values(sql)).toEqual(['landlord', 'u1']);
    expect(user).toBe(row);
  });

  it('updateRole returns undefined when no row matches', async () => {
    expect(await new UserRepository(fakeSql([])).updateRole('u1', 'admin')).toBeUndefined();
  });
});
