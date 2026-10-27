import type postgres from 'postgres';
import type { User } from '../user/user.model.js';

export class AuthRepository {
  constructor(private readonly sql: postgres.Sql) {}

  async createSession(userId: string, tokenHash: string): Promise<string> {
    const rows = await this.sql<{ expires_at: string }[]>`
      INSERT INTO auth_sessions (id, user_id, token_hash, expires_at)
      VALUES (gen_random_uuid(), ${userId}, ${tokenHash}, NOW() + INTERVAL '30 days')
      RETURNING expires_at
    `;
    return rows[0]!.expires_at;
  }

  async getUserForToken(tokenHash: string): Promise<User | null> {
    const rows = await this.sql<User[]>`
      SELECT u.id, u.name, u.email, u.created_at
      FROM auth_sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ${tokenHash} AND s.expires_at > NOW()
    `;
    return rows[0] ?? null;
  }

  async deleteSession(tokenHash: string): Promise<boolean> {
    const result = await this.sql`
      DELETE FROM auth_sessions WHERE token_hash = ${tokenHash}
    `;
    return result.count > 0;
  }
}
