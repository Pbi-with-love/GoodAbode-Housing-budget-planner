import type postgres from 'postgres';
import type { Amenity } from './amenities.model.js';

export class AmenitiesRepository {
  constructor(private readonly sql: postgres.Sql) {}

  async list(): Promise<Amenity[]> {
    return this.sql<Amenity[]>`
      SELECT id, key, name, category, icon
      FROM amenities
      ORDER BY category, name
    `;
  }
}
