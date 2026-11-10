import type postgres from 'postgres';
import type { User, UserCredentials } from './user.model.js';

export class UserRepository {
  constructor(private readonly sql: postgres.Sql) {}

  async createUser(name: string, email: string, passwordHash: string): Promise<User> {
    const rows = await this.sql<User[]>`
      INSERT INTO users (id, name, email, password_hash)
      VALUES (gen_random_uuid(), ${name}, ${email}, ${passwordHash})
      RETURNING id, name, email, created_at
    `;
    return rows[0]!;
  }

  async getUserCredentials(email: string): Promise<UserCredentials | null> {
    const rows = await this.sql<UserCredentials[]>`
      SELECT id, name, email, password_hash, created_at
      FROM users
      WHERE email = ${email}
    `;
    return rows[0] ?? null;
  }

  async updateName(userId: string, name: string): Promise<User | undefined> {
    const rows = await this.sql<User[]>`
      UPDATE users
      SET name = ${name}, updated_at = NOW()
      WHERE id = ${userId}
      RETURNING id, name, email, created_at
    `;
    return rows[0];
  }
}
