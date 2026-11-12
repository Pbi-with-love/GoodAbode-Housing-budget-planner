import type postgres from 'postgres';
import type { Amenity, AmenityFields, AmenityInput } from './amenities.model.js';

export class AmenitiesRepository {
  constructor(private readonly sql: postgres.Sql) {}

  async list(): Promise<Amenity[]> {
    return this.sql<Amenity[]>`
      SELECT id, key, name, category, icon
      FROM amenities
      ORDER BY category, name
    `;
  }

  async get(id: string): Promise<Amenity | undefined> {
    const rows = await this.sql<Amenity[]>`
      SELECT id, key, name, category, icon FROM amenities WHERE id = ${id}
    `;
    return rows[0];
  }

  async create(input: AmenityInput): Promise<Amenity> {
    const rows = await this.sql<Amenity[]>`
      INSERT INTO amenities (id, key, name, category, icon)
      VALUES (${crypto.randomUUID()}, ${input.key}, ${input.name}, ${input.category}, ${input.icon})
      RETURNING id, key, name, category, icon
    `;
    return rows[0]!;
  }

  async update(id: string, fields: AmenityFields): Promise<Amenity | undefined> {
    const rows = await this.sql<Amenity[]>`
      UPDATE amenities
      SET name = ${fields.name}, category = ${fields.category}, icon = ${fields.icon}, updated_at = NOW()
      WHERE id = ${id}
      RETURNING id, key, name, category, icon
    `;
    return rows[0];
  }

  async delete(id: string): Promise<'deleted' | 'in_use' | 'not_found'> {
    return this.sql.begin(async (tx) => {
      // The FK cascades, so the row lock is what makes the in-use check safe.
      const rows = await tx`SELECT id FROM amenities WHERE id = ${id} FOR UPDATE`;
      if (rows.length === 0) return 'not_found';
      const [link] = await tx<{ used: boolean }[]>`
        SELECT EXISTS (SELECT 1 FROM housing_amenities WHERE amenity_id = ${id}) AS used
      `;
      if (link?.used) return 'in_use';
      await tx`DELETE FROM amenities WHERE id = ${id}`;
      return 'deleted';
    });
  }
}
