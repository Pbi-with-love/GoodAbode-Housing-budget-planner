import crypto from 'node:crypto';
import type postgres from 'postgres';
import type { Location, LocationDraft } from './location.model.js';

interface LocationRow {
  id: string;
  address: string;
  city: string;
  postal_code: string;
  country: string;
  latitude: string | number;
  longitude: string | number;
}

function toLocation(row: LocationRow): Location {
  return {
    id: row.id,
    address: row.address,
    city: row.city,
    postal_code: row.postal_code,
    country: row.country,
    latitude: typeof row.latitude === 'string' ? parseFloat(row.latitude) : row.latitude,
    longitude: typeof row.longitude === 'string' ? parseFloat(row.longitude) : row.longitude,
  };
}

export class LocationRepository {
  constructor(private readonly sql: postgres.Sql) {}

  async list(): Promise<Location[]> {
    const rows = await this.sql<LocationRow[]>`
      SELECT id, address, city, postal_code, country,
             latitude, longitude
      FROM locations
      ORDER BY created_at DESC, id DESC
    `;
    return rows.map(toLocation);
  }

  async get(id: string): Promise<Location | undefined> {
    const rows = await this.sql<LocationRow[]>`
      SELECT id, address, city, postal_code, country,
             latitude, longitude
      FROM locations
      WHERE id = ${id}
    `;
    const row = rows[0];
    return row ? toLocation(row) : undefined;
  }

  async create(draft: LocationDraft): Promise<Location> {
    const rows = await this.sql<LocationRow[]>`
      INSERT INTO locations (id, address, city, postal_code, country, latitude, longitude)
      VALUES (
        ${crypto.randomUUID()},
        ${draft.address},
        ${draft.city},
        ${draft.postal_code},
        ${draft.country},
        ${draft.latitude}::numeric,
        ${draft.longitude}::numeric
      )
      RETURNING id, address, city, postal_code, country, latitude, longitude
    `;
    return toLocation(rows[0]!);
  }

  async update(id: string, draft: LocationDraft): Promise<Location | undefined> {
    const rows = await this.sql<LocationRow[]>`
      UPDATE locations
      SET address = ${draft.address},
          city = ${draft.city},
          postal_code = ${draft.postal_code},
          country = ${draft.country},
          latitude = ${draft.latitude}::numeric,
          longitude = ${draft.longitude}::numeric,
          updated_at = NOW()
      WHERE id = ${id}
      RETURNING id, address, city, postal_code, country, latitude, longitude
    `;
    const row = rows[0];
    return row ? toLocation(row) : undefined;
  }

  async delete(id: string): Promise<boolean> {
    const result = await this.sql`
      DELETE FROM locations WHERE id = ${id}
    `;
    return result.count > 0;
  }
}
