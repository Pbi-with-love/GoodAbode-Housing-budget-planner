import type postgres from 'postgres';
import { toUser, type User, type UserRow } from '../user/user.model.js';
import type { StorageDriver } from '../media/index.js';

export class AuthRepository {
  constructor(
    private readonly sql: postgres.Sql,
    private readonly storage: StorageDriver,
  ) {}

  async createSession(userId: string, tokenHash: string): Promise<string> {
    const rows = await this.sql<{ expires_at: string }[]>`
      INSERT INTO auth_sessions (id, user_id, token_hash, expires_at)
      VALUES (gen_random_uuid(), ${userId}, ${tokenHash}, NOW() + INTERVAL '30 days')
      RETURNING expires_at
    `;
    return rows[0]!.expires_at;
  }

  async getSessionForToken(
    tokenHash: string,
  ): Promise<{ user: User; needsRenewal: boolean } | null> {
    const rows = await this.sql<(UserRow & { needs_renewal: boolean })[]>`
      SELECT u.id, u.name, u.email, u.role, u.phone, u.avatar_key, u.created_at,
        s.expires_at < NOW() + INTERVAL '7 days' AS needs_renewal
      FROM auth_sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ${tokenHash} AND s.expires_at > NOW()
    `;
    if (!rows[0]) return null;
    const { needs_renewal, ...user } = rows[0];
    return { user: toUser(user, this.storage), needsRenewal: needs_renewal };
  }

  async renewSession(tokenHash: string): Promise<void> {
    await this.sql`
      UPDATE auth_sessions SET expires_at = NOW() + INTERVAL '30 days' WHERE token_hash = ${tokenHash} AND expires_at > NOW()
    `;
  }

  async deleteSession(tokenHash: string): Promise<boolean> {
    const result = await this.sql`
      DELETE FROM auth_sessions WHERE token_hash = ${tokenHash}
    `;
    return result.count > 0;
  }

  async deleteUserSessions(userId: string): Promise<number> {
    const result = await this.sql`
      DELETE FROM auth_sessions WHERE user_id = ${userId}
    `;
    return result.count;
  }

  async deleteExpiredSessions(): Promise<number> {
    const result = await this.sql`
      DELETE FROM auth_sessions WHERE expires_at < NOW()
    `;
    return result.count;
  }
}
