import crypto from 'node:crypto';
import type postgres from 'postgres';
import type { Favorite } from './favorites.model.js';

export class FavoritesRepository {
  constructor(private readonly sql: postgres.Sql) {}

  async listIds(userId: string): Promise<string[]> {
    const rows = await this.sql<{ housing_id: string }[]>`
      SELECT housing_id
      FROM saved_housings
      WHERE user_id = ${userId}
      ORDER BY created_at DESC
    `;
    return rows.map((row) => row.housing_id);
  }

  async list(userId: string): Promise<Favorite[]> {
    const rows = await this.sql<Favorite[]>`
      SELECT housing_id, created_at
      FROM saved_housings
      WHERE user_id = ${userId}
      ORDER BY created_at DESC
    `;
    return rows;
  }

  async add(userId: string, housingId: string): Promise<void> {
    await this.sql`
      INSERT INTO saved_housings (id, user_id, housing_id)
      VALUES (${crypto.randomUUID()}, ${userId}, ${housingId})
      ON CONFLICT (user_id, housing_id) DO NOTHING
    `;
  }

  async remove(userId: string, housingId: string): Promise<boolean> {
    const result = await this.sql`
      DELETE FROM saved_housings
      WHERE user_id = ${userId} AND housing_id = ${housingId}
    `;
    return result.count > 0;
  }
}
