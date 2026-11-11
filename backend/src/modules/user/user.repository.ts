import type postgres from 'postgres';
import type { Role, User, UserCredentials } from './user.model.js';

export class UserRepository {
  constructor(private readonly sql: postgres.Sql) {}

  async createUser(name: string, email: string, passwordHash: string, role: Role): Promise<User> {
    const rows = await this.sql<User[]>`
      INSERT INTO users (id, name, email, password_hash, role)
      VALUES (gen_random_uuid(), ${name}, ${email}, ${passwordHash}, ${role})
      RETURNING id, name, email, role, phone, NULL AS avatar_url, created_at
    `;
    return rows[0]!;
  }

  async getUserCredentials(email: string): Promise<UserCredentials | null> {
    const rows = await this.sql<UserCredentials[]>`
      -- shortcut: avatar_url is NULL until P4-3 builds it from avatar_key
      SELECT id, name, email, role, phone, NULL AS avatar_url, password_hash, created_at
      FROM users
      WHERE email = ${email}
    `;
    return rows[0] ?? null;
  }

  async updateAccount(
    userId: string,
    fields: { name?: string; phone?: string | null },
  ): Promise<User | undefined> {
    const rows = await this.sql<User[]>`
      UPDATE users
      SET ${this.sql(fields)}, updated_at = NOW()
      WHERE id = ${userId}
      RETURNING id, name, email, role, phone, NULL AS avatar_url, created_at
    `;
    return rows[0];
  }

  async updateRole(userId: string, role: Role): Promise<User | undefined> {
    const rows = await this.sql<User[]>`
      UPDATE users SET role = ${role}, updated_at = NOW() WHERE id = ${userId}
      RETURNING id, name, email, role, phone, NULL AS avatar_url, created_at
    `;
    return rows[0];
  }
}
