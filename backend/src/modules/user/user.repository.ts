import type postgres from 'postgres';
import { avatarUrl, toUser, type Role, type User, type UserCredentials, type UserRow } from './user.model.js';
import type { PublicUser } from '../housing/housing.model.js';
import type { StorageDriver } from '../media/index.js';

export type ListingStats = { listing_id: string; saves: number; enquiries: number; unread_enquiries: number };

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

  async changePassword(userId: string, oldHash: string, newHash: string, currentTokenHash: string): Promise<boolean> {
    return this.sql.begin(async (tx) => {
      const rows = await tx`
        UPDATE users SET password_hash = ${newHash}, updated_at = NOW()
        WHERE id = ${userId} AND password_hash = ${oldHash} RETURNING id
      `;
      if (rows.length === 0) return false;
      await tx`DELETE FROM auth_sessions WHERE user_id = ${userId} AND token_hash <> ${currentTokenHash}`;
      return true;
    });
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

  async getPublic(id: string): Promise<PublicUser | undefined> {
    const rows = await this.sql<{ id: string; name: string; avatar_key: string | null; listing_count: number }[]>`
      SELECT u.id, u.name, u.avatar_key,
             (SELECT COUNT(*)::int FROM housing_options o
              WHERE o.owner_id = u.id AND o.status = 'published') AS listing_count
      FROM users u
      WHERE u.id = ${id}
    `;
    const r = rows[0];
    return r && { id: r.id, name: r.name, avatar_url: avatarUrl(this.storage, r.avatar_key), listing_count: r.listing_count };
  }

  /** Interest counts for every listing the owner has, in any status. */
  async listingStats(ownerId: string): Promise<ListingStats[]> {
    // Unread follows MessagingRepository.unreadCount: a message from the other side newer than my read marker.
    return this.sql<ListingStats[]>`
      SELECT h.id AS listing_id, s.saves, e.enquiries, e.unread_enquiries
      FROM housing_options h
      CROSS JOIN LATERAL (
        SELECT COUNT(*)::int AS saves FROM saved_housings WHERE housing_id = h.id
      ) s
      CROSS JOIN LATERAL (
        SELECT COUNT(*)::int AS enquiries,
          COUNT(*) FILTER (WHERE EXISTS (
            SELECT 1 FROM private_messages m WHERE m.conversation_id = c.id AND m.sender_id <> ${ownerId}
              AND m.created_at > COALESCE(CASE WHEN c.participant_one = ${ownerId}
                THEN c.one_read_at ELSE c.two_read_at END, '-infinity'::timestamptz)
          ))::int AS unread_enquiries
        FROM message_conversations c
        WHERE c.listing_id = h.id
          AND (c.participant_one = ${ownerId} OR c.participant_two = ${ownerId})
          AND NOT (CASE WHEN c.participant_one = ${ownerId} THEN c.one_hidden ELSE c.two_hidden END)
      ) e
      WHERE h.owner_id = ${ownerId}
      ORDER BY h.created_at DESC, h.id
    `;
  }
}
