import type postgres from 'postgres';
import { toUser, type Role, type User, type UserCredentials, type UserRow } from './user.model.js';
import type { StorageDriver } from '../media/index.js';

export class UserRepository {
  constructor(
    private readonly sql: postgres.Sql,
    private readonly storage: StorageDriver,
  ) {}

  async createUser(name: string, email: string, passwordHash: string, role: Role): Promise<User> {
    const rows = await this.sql<User[]>`
      INSERT INTO users (id, name, email, password_hash, role)
      VALUES (gen_random_uuid(), ${name}, ${email}, ${passwordHash}, ${role})
      RETURNING id, name, email, role, phone, NULL AS avatar_url, created_at
    `;
    return rows[0]!;
  }

  async getUserCredentials(email: string): Promise<UserCredentials | null> {
    const rows = await this.sql<(UserRow & { password_hash: string })[]>`
      SELECT id, name, email, role, phone, avatar_key, password_hash, created_at
      FROM users
      WHERE email = ${email}
    `;
    return rows[0] ? toUser(rows[0], this.storage) : null;
  }

  async updateAccount(
    userId: string,
    fields: { name?: string; phone?: string | null },
  ): Promise<User | undefined> {
    const rows = await this.sql<UserRow[]>`
      UPDATE users
      SET ${this.sql(fields)}, updated_at = NOW()
      WHERE id = ${userId}
      RETURNING id, name, email, role, phone, avatar_key, created_at
    `;
    return rows[0] ? toUser(rows[0], this.storage) : undefined;
  }

  async setAvatarKey(userId: string, key: string): Promise<{ user: User; oldKey: string | null } | undefined> {
    const rows = await this.sql<(UserRow & { old_avatar_key: string | null })[]>`
      UPDATE users u SET avatar_key = ${key}, updated_at = NOW()
      FROM users old WHERE u.id = old.id AND u.id = ${userId}
      RETURNING u.id, u.name, u.email, u.role, u.phone, u.avatar_key, u.created_at, old.avatar_key AS old_avatar_key
    `;
    if (!rows[0]) return undefined;
    const { old_avatar_key, ...row } = rows[0];
    return { user: toUser(row, this.storage), oldKey: old_avatar_key };
  }

  async updateRole(userId: string, role: Role): Promise<User | undefined> {
    const rows = await this.sql<UserRow[]>`
      UPDATE users SET role = ${role}, updated_at = NOW() WHERE id = ${userId}
      RETURNING id, name, email, role, phone, avatar_key, created_at
    `;
    return rows[0] ? toUser(rows[0], this.storage) : undefined;
  }
}
