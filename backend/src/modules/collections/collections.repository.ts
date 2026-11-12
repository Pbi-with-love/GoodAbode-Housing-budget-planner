import crypto from 'node:crypto';
import type postgres from 'postgres';
import { offsetOf, type PageParams } from '../../shared/pagination.js';
import type { Collection } from './collections.model.js';

interface CollectionRow {
  id: string;
  name: string;
  created_at: string;
  item_count: string | number;
}

function toCollection(row: CollectionRow): Collection {
  return {
    id: row.id,
    name: row.name,
    created_at: row.created_at,
    item_count: typeof row.item_count === 'string' ? parseInt(row.item_count, 10) : row.item_count,
  };
}

export class CollectionsRepository {
  constructor(private readonly sql: postgres.Sql) {}

  async list(userId: string): Promise<Collection[]> {
    const rows = await this.sql<CollectionRow[]>`
      SELECT c.id, c.name, c.created_at, COUNT(h.id)::int AS item_count
      FROM collections c
      LEFT JOIN collection_items ci ON ci.collection_id = c.id
      LEFT JOIN housing_options h ON h.id = ci.housing_id
        AND (h.status IN ('published', 'rented') OR h.owner_id = ${userId})
      WHERE c.user_id = ${userId}
      GROUP BY c.id, c.name, c.created_at
      ORDER BY c.created_at ASC, c.id ASC
    `;
    return rows.map(toCollection);
  }

  async get(userId: string, id: string): Promise<Collection | undefined> {
    const rows = await this.sql<CollectionRow[]>`
      SELECT c.id, c.name, c.created_at, COUNT(h.id)::int AS item_count
      FROM collections c
      LEFT JOIN collection_items ci ON ci.collection_id = c.id
      LEFT JOIN housing_options h ON h.id = ci.housing_id
        AND (h.status IN ('published', 'rented') OR h.owner_id = ${userId})
      WHERE c.user_id = ${userId} AND c.id = ${id}
      GROUP BY c.id, c.name, c.created_at
    `;
    return rows[0] ? toCollection(rows[0]) : undefined;
  }

  async create(userId: string, name: string): Promise<Collection> {
    const rows = await this.sql<{ id: string; name: string; created_at: string }[]>`
      INSERT INTO collections (id, user_id, name)
      VALUES (${crypto.randomUUID()}, ${userId}, ${name})
      RETURNING id, name, created_at
    `;
    return { ...rows[0]!, item_count: 0 };
  }

  async rename(userId: string, id: string, name: string): Promise<Collection | undefined> {
    const result = await this.sql`
      UPDATE collections
      SET name = ${name}, updated_at = NOW()
      WHERE id = ${id} AND user_id = ${userId}
    `;
    if (result.count === 0) {
      return undefined;
    }
    return this.get(userId, id);
  }

  async delete(userId: string, id: string): Promise<boolean> {
    const result = await this.sql`
      DELETE FROM collections WHERE id = ${id} AND user_id = ${userId}
    `;
    return result.count > 0;
  }

  /** Savable items (published, rented, or the user's own), newest added first. */
  async listItemPage(
    collectionId: string,
    userId: string,
    params: PageParams,
  ): Promise<{ ids: string[]; total: number }> {
    const [rows, counts] = await Promise.all([
      this.sql<{ housing_id: string }[]>`
        SELECT ci.housing_id
        FROM collection_items ci
        JOIN housing_options h ON h.id = ci.housing_id
        WHERE ci.collection_id = ${collectionId}
          AND (h.status IN ('published', 'rented') OR h.owner_id = ${userId})
        ORDER BY ci.created_at DESC, ci.housing_id
        LIMIT ${params.page_size} OFFSET ${offsetOf(params)}
      `,
      this.sql<{ total: number }[]>`
        SELECT COUNT(*)::int AS total
        FROM collection_items ci
        JOIN housing_options h ON h.id = ci.housing_id
        WHERE ci.collection_id = ${collectionId}
          AND (h.status IN ('published', 'rented') OR h.owner_id = ${userId})
      `,
    ]);
    return { ids: rows.map((row) => row.housing_id), total: counts[0]?.total ?? 0 };
  }

  async addItem(collectionId: string, housingId: string): Promise<void> {
    await this.sql`
      INSERT INTO collection_items (collection_id, housing_id)
      VALUES (${collectionId}, ${housingId})
      ON CONFLICT (collection_id, housing_id) DO NOTHING
    `;
  }

  async removeItem(collectionId: string, housingId: string): Promise<boolean> {
    const result = await this.sql`
      DELETE FROM collection_items
      WHERE collection_id = ${collectionId} AND housing_id = ${housingId}
    `;
    return result.count > 0;
  }
}
