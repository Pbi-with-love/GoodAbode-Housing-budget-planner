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

  it('updateName returns the role', async () => {
    const sql = fakeSql([row]);

    const user = await new UserRepository(sql).updateName('u1', 'Jane');

    expect(text(sql)).toContain('RETURNING id, name, email, role, phone, NULL AS avatar_url, created_at');
    expect(user?.role).toBe('landlord');
  });
});
