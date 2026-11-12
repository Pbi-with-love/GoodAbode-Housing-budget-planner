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

const storage = { publicUrl: (k: string) => 'https://m.test/' + k } as any;
const row = { id: 'u1', name: 'John', email: 'j@example.com', role: 'landlord', phone: null, avatar_url: null, created_at: 'x' };

describe('UserRepository', () => {
  it('createUser inserts and returns the role', async () => {
    const sql = fakeSql([row]);

    const user = await new UserRepository(sql, storage).createUser('John', 'j@example.com', 'hash', 'landlord');

    expect(text(sql)).toContain('INSERT INTO users (id, name, email, password_hash, role)');
    expect(text(sql)).toContain('RETURNING id, name, email, role, phone, NULL AS avatar_url, created_at');
    expect(values(sql)).toEqual(['John', 'j@example.com', 'hash', 'landlord']);
    expect(user.role).toBe('landlord');
  });

  it('getUserCredentials selects the role and builds avatar_url', async () => {
    const { avatar_url: _a, ...base } = row;
    const sql = fakeSql([{ ...base, avatar_key: 'avatars/u1/a', password_hash: 'hash' }]);

    const creds = await new UserRepository(sql, storage).getUserCredentials('j@example.com');

    expect(text(sql)).toContain('role, phone, avatar_key, password_hash');
    expect(text(sql)).not.toContain('NULL AS avatar_url');
    expect(creds?.role).toBe('landlord');
    expect(creds?.avatar_url).toBe('https://m.test/avatars/u1/a-thumb.webp');
    expect('avatar_key' in creds!).toBe(false);
  });

  it('updateAccount sets only the given columns and returns phone', async () => {
    const sql = vi.fn((...args: unknown[]) =>
      Array.isArray(args[0]) && 'raw' in args[0] ? Promise.resolve([{ ...row, avatar_key: null }]) : 'SET_FIELDS',
    ) as unknown as postgres.Sql;

    const user = await new UserRepository(sql, storage).updateAccount('u1', { phone: null });

    const calls = (sql as unknown as SqlMock).mock.calls;
    expect(calls[0]![0]).toEqual({ phone: null });
    const query = calls[1]!;
    const t = (query[0] as string[]).join('?').replace(/\s+/g, ' ');
    expect(t).toContain('UPDATE users SET ?, updated_at = NOW() WHERE id = ?');
    expect(t).toContain('RETURNING id, name, email, role, phone, avatar_key, created_at');
    expect(t).not.toContain('NULL AS avatar_url');
    expect(user?.avatar_url).toBeNull();
    expect(query.slice(1)).toEqual(['SET_FIELDS', 'u1']);
    expect(user?.phone).toBeNull();
  });

  it('updateRole updates the role and builds avatar_url', async () => {
    const { avatar_url: _a, ...base } = row;
    const sql = fakeSql([{ ...base, avatar_key: 'avatars/u1/a' }]);

    const user = await new UserRepository(sql, storage).updateRole('u1', 'landlord');

    expect(sql).toHaveBeenCalledTimes(1);
    expect(text(sql)).toContain('UPDATE users SET role = ?, updated_at = NOW() WHERE id = ?');
    expect(text(sql)).toContain('RETURNING id, name, email, role, phone, avatar_key, created_at');
    expect(text(sql)).not.toContain('NULL AS avatar_url');
    expect(values(sql)).toEqual(['landlord', 'u1']);
    expect(user?.avatar_url).toBe('https://m.test/avatars/u1/a-thumb.webp');
    expect('avatar_key' in user!).toBe(false);
  });

  it('updateRole gives avatar_url null when the user has no avatar', async () => {
    const { avatar_url: _a, ...base } = row;
    const user = await new UserRepository(fakeSql([{ ...base, avatar_key: null }]), storage).updateRole('u1', 'admin');
    expect(user?.avatar_url).toBeNull();
  });

  it('updateRole returns undefined when no row matches', async () => {
    expect(await new UserRepository(fakeSql([]), storage).updateRole('u1', 'admin')).toBeUndefined();
  });

  it('setAvatarKey updates in one query and returns the user and the old key', async () => {
    const { avatar_url: _a, ...base } = row;
    const sql = fakeSql([{ ...base, avatar_key: 'avatars/u1/b', old_avatar_key: 'avatars/u1/a' }]);

    const result = await new UserRepository(sql, storage).setAvatarKey('u1', 'avatars/u1/b');

    expect(sql).toHaveBeenCalledTimes(1);
    expect(text(sql)).toContain('UPDATE users u SET avatar_key = ?, updated_at = NOW() FROM users old WHERE u.id = old.id AND u.id = ?');
    expect(text(sql)).toContain('old.avatar_key AS old_avatar_key');
    expect(values(sql)).toEqual(['avatars/u1/b', 'u1']);
    expect(result?.oldKey).toBe('avatars/u1/a');
    expect(result?.user.avatar_url).toBe('https://m.test/avatars/u1/b-thumb.webp');
    expect('avatar_key' in result!.user).toBe(false);
    expect('old_avatar_key' in result!.user).toBe(false);
  });

  it('setAvatarKey returns undefined when no row matches', async () => {
    expect(await new UserRepository(fakeSql([]), storage).setAvatarKey('u1', 'k')).toBeUndefined();
  });
});
