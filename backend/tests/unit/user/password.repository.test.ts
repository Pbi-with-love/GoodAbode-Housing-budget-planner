import type postgres from 'postgres';
import { UserRepository } from '../../../src/modules/user/user.repository.js';

describe('Password transaction', () => {
  it('updates only the matching hash and revokes other sessions in the same transaction', async () => {
    const tx = vi.fn().mockResolvedValueOnce([{ id: 'u1' }]).mockResolvedValueOnce([]);
    const begin = vi.fn(async (fn: (sql: unknown) => unknown) => fn(tx));
    const repo = new UserRepository({ begin } as unknown as postgres.Sql, {} as never);
    expect(await repo.changePassword('u1', 'old-hash', 'new-hash', 'current-token-hash')).toBe(true);
    expect(begin).toHaveBeenCalledOnce();
    const [update, revoke] = tx.mock.calls;
    expect(update![0].join('?')).toContain('password_hash =');
    expect(update!.slice(1)).toEqual(['new-hash', 'u1', 'old-hash']);
    expect(revoke![0].join('?')).toContain('token_hash <>');
    expect(revoke!.slice(1)).toEqual(['u1', 'current-token-hash']);
  });
  it('does not revoke sessions when the expected password has changed', async () => {
    const tx = vi.fn().mockResolvedValue([]);
    const begin = vi.fn(async (fn: (sql: unknown) => unknown) => fn(tx));
    const repo = new UserRepository({ begin } as unknown as postgres.Sql, {} as never);
    expect(await repo.changePassword('u1', 'old', 'new', 'token')).toBe(false);
    expect(tx).toHaveBeenCalledOnce();
  });
});
