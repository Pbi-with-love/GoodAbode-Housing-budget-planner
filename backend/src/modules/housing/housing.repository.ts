import crypto from 'node:crypto';
import type postgres from 'postgres';
import type {
  HousingOption,
  HousingDraft,
  HousingImage,
  Amenity,
} from './housing.model.js';
import type { Location } from '../location/location.model.js';

interface HousingRow {
  id: string;
  location_id: string;
  name: string;
  rent: string | number;
  utilities: string | number;
  internet: string | number;
  bedrooms: number;
  bathrooms: number;
  size_m2: string | number;
  description: string | null;
  housing_type: string;
  address: string;
  city: string;
  postal_code: string;
  country: string;
  latitude: string | number;
  longitude: string | number;
}

interface ImageRow {
  id: string;
  housing_id: string;
  image_url: string;
  display_order: number;
}

interface AmenityRow {
  id: string;
  name: string;
}

function pf(val: string | number): number {
  return typeof val === 'string' ? parseFloat(val) : val;
}

function toLocation(row: HousingRow): Location {
  return {
    id: row.location_id,
    address: row.address,
    city: row.city,
    postal_code: row.postal_code,
    country: row.country,
    latitude: pf(row.latitude),
    longitude: pf(row.longitude),
  };
}

function toHousingOption(
  row: HousingRow,
  images: HousingImage[],
  amenities: Amenity[],
): HousingOption {
  return {
    id: row.id,
    location: toLocation(row),
    name: row.name,
    rent: pf(row.rent),
    utilities: pf(row.utilities),
    internet: pf(row.internet),
    bedrooms: row.bedrooms,
    bathrooms: row.bathrooms,
    size_m2: pf(row.size_m2),
    description: row.description,
    housing_type: row.housing_type,
    images,
    amenities,
  };
}

export class HousingRepository {
  constructor(private readonly sql: postgres.Sql) {}

  private async loadImages(tx: postgres.Sql, housingId: string): Promise<HousingImage[]> {
    const rows = await tx<ImageRow[]>`
      SELECT id, housing_id, image_url, display_order
      FROM housing_images
      WHERE housing_id = ${housingId}
      ORDER BY display_order, id
    `;
    return rows.map((r) => ({
      id: r.id,
      housing_id: r.housing_id,
      image_url: r.image_url,
      display_order: r.display_order,
    }));
  }

  private async loadAmenities(tx: postgres.Sql, housingId: string): Promise<Amenity[]> {
    const rows = await tx<AmenityRow[]>`
      SELECT a.id, a.name
      FROM amenities a
      JOIN housing_amenities ha ON ha.amenity_id = a.id
      WHERE ha.housing_id = ${housingId}
      ORDER BY a.name
    `;
    return rows.map((r) => ({ id: r.id, name: r.name }));
  }

  private async fetchOptions(id?: string): Promise<HousingOption[]> {
    let rows: HousingRow[];

    if (id !== undefined) {
      rows = await this.sql<HousingRow[]>`
        SELECT h.id, h.location_id, h.name,
               h.rent, h.utilities, h.internet,
               h.bedrooms, h.bathrooms, h.size_m2,
               h.description, h.housing_type,
               l.address, l.city, l.postal_code, l.country,
               l.latitude, l.longitude
        FROM housing_options h
        JOIN locations l ON l.id = h.location_id
        WHERE h.id = ${id}
        ORDER BY h.created_at DESC
      `;
    } else {
      rows = await this.sql<HousingRow[]>`
        SELECT h.id, h.location_id, h.name,
               h.rent, h.utilities, h.internet,
               h.bedrooms, h.bathrooms, h.size_m2,
               h.description, h.housing_type,
               l.address, l.city, l.postal_code, l.country,
               l.latitude, l.longitude
        FROM housing_options h
        JOIN locations l ON l.id = h.location_id
        ORDER BY h.created_at DESC
      `;
    }

    const options: HousingOption[] = [];
    for (const row of rows) {
      const images = await this.loadImages(this.sql, row.id);
      const amenities = await this.loadAmenities(this.sql, row.id);
      options.push(toHousingOption(row, images, amenities));
    }
    return options;
  }

  async list(): Promise<HousingOption[]> {
    return this.fetchOptions();
  }

  async get(id: string): Promise<HousingOption | undefined> {
    const options = await this.fetchOptions(id);
    return options[0];
  }

  async create(draft: HousingDraft): Promise<HousingOption> {
    const housingId = crypto.randomUUID();

    await this.sql.begin(async (tx) => {
      // 1. Insert location
      const locRows = await tx<{ id: string }[]>`
        INSERT INTO locations (id, address, city, postal_code, country, latitude, longitude)
        VALUES (
          ${crypto.randomUUID()},
          ${draft.location.address},
          ${draft.location.city},
          ${draft.location.postal_code},
          ${draft.location.country},
          ${draft.location.latitude}::numeric,
          ${draft.location.longitude}::numeric
        )
        RETURNING id
      `;
      const locationId = locRows[0]!.id;

      // 2. Insert housing option
      await tx`
        INSERT INTO housing_options
          (id, location_id, name, rent, utilities, internet, bedrooms, bathrooms, size_m2, description, housing_type)
        VALUES (
          ${housingId},
          ${locationId},
          ${draft.name},
          ${draft.rent}::numeric,
          ${draft.utilities}::numeric,
          ${draft.internet}::numeric,
          ${draft.bedrooms},
          ${draft.bathrooms},
          ${draft.size_m2}::numeric,
          ${draft.description},
          ${draft.housing_type}
        )
      `;

      // 3. Insert images
      for (const image of draft.images) {
        await tx`
          INSERT INTO housing_images (id, housing_id, image_url, display_order)
          VALUES (${crypto.randomUUID()}, ${housingId}, ${image.image_url}, ${image.display_order})
        `;
      }

      // 4. Handle amenities
      for (const amenity of draft.amenities) {
        const amenityRows = await tx<{ id: string }[]>`
          INSERT INTO amenities (id, name)
          VALUES (${crypto.randomUUID()}, ${amenity.name})
          ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name
          RETURNING id
        `;
        const amenityId = amenityRows[0]!.id;

        await tx`
          INSERT INTO housing_amenities (housing_id, amenity_id)
          VALUES (${housingId}, ${amenityId})
        `;
      }
    });

    const option = await this.get(housingId);
    return option!;
  }

  async update(draft: HousingDraft): Promise<HousingOption | undefined> {
    const housingId = draft.id!;

    const found = await this.sql.begin(async (tx) => {
      // 1. Get current location_id with row lock
      const lockRows = await tx<{ location_id: string }[]>`
        SELECT location_id FROM housing_options WHERE id = ${housingId} FOR UPDATE
      `;
      if (lockRows.length === 0) {
        return false;
      }
      const locationId = lockRows[0]!.location_id;

      // 2. Update location
      await tx`
        UPDATE locations
        SET address = ${draft.location.address},
            city = ${draft.location.city},
            postal_code = ${draft.location.postal_code},
            country = ${draft.location.country},
            latitude = ${draft.location.latitude}::numeric,
            longitude = ${draft.location.longitude}::numeric,
            updated_at = NOW()
        WHERE id = ${locationId}
      `;

      // 3. Update housing option
      await tx`
        UPDATE housing_options
        SET name = ${draft.name},
            rent = ${draft.rent}::numeric,
            utilities = ${draft.utilities}::numeric,
            internet = ${draft.internet}::numeric,
            bedrooms = ${draft.bedrooms},
            bathrooms = ${draft.bathrooms},
            size_m2 = ${draft.size_m2}::numeric,
            description = ${draft.description},
            housing_type = ${draft.housing_type},
            updated_at = NOW()
        WHERE id = ${housingId}
      `;

      // 4. Delete old images
      await tx`DELETE FROM housing_images WHERE housing_id = ${housingId}`;

      // 5. Insert new images
      for (const image of draft.images) {
        await tx`
          INSERT INTO housing_images (id, housing_id, image_url, display_order)
          VALUES (${crypto.randomUUID()}, ${housingId}, ${image.image_url}, ${image.display_order})
        `;
      }

      // 6. Delete old amenity associations
      await tx`DELETE FROM housing_amenities WHERE housing_id = ${housingId}`;

      // 7. Insert new amenities
      for (const amenity of draft.amenities) {
        const amenityRows = await tx<{ id: string }[]>`
          INSERT INTO amenities (id, name)
          VALUES (${crypto.randomUUID()}, ${amenity.name})
          ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name
          RETURNING id
        `;
        const amenityId = amenityRows[0]!.id;

        await tx`
          INSERT INTO housing_amenities (housing_id, amenity_id)
          VALUES (${housingId}, ${amenityId})
        `;
      }

      return true;
    });

    if (!found) {
      return undefined;
    }

    return this.get(housingId);
  }

  async delete(id: string): Promise<boolean> {
    const result = await this.sql`
      DELETE FROM housing_options WHERE id = ${id}
    `;
    return result.count > 0;
  }
}
