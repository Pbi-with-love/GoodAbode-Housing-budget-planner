import crypto from 'node:crypto';
import type postgres from 'postgres';
import type {
  HousingOption,
  HousingDraft,
  HousingImage,
  ImageRecord,
  Amenity,
  ListingStatus,
} from './housing.model.js';
import { toListingImage } from './housing.model.js';
import type { StorageDriver } from '../media/index.js';
import type { ListingPatchFields, ListingSearch, ListingSort } from './housing.schema.js';
import { AppError } from '../../shared/errors.js';
import { offsetOf } from '../../shared/pagination.js';
import type { PageParams } from '../../shared/pagination.js';
import type { Location } from '../location/location.model.js';
import type { BrowseAfter, BrowseSort } from './housing.browse.js';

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
  status: ListingStatus;
  deposit: string | number | null;
  available_from: string | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  owner_id: string | null;
  owner_name: string | null;
  owner_listing_count: number;
}

type ImageRow = { housing_id: string } & ImageRecord;

interface AmenityRow extends Amenity {
  housing_id: string;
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
    owner:
      row.owner_id === null
        ? null
        : {
            id: row.owner_id,
            name: row.owner_name!,
            // shortcut: avatar_url is null until the phase-4 media pipeline adds MEDIA_BASE_URL
            avatar_url: null,
            listing_count: row.owner_listing_count,
          },
    status: row.status,
    rent: pf(row.rent),
    utilities: pf(row.utilities),
    internet: pf(row.internet),
    deposit: row.deposit === null ? null : pf(row.deposit),
    available_from: row.available_from,
    bedrooms: row.bedrooms,
    bathrooms: row.bathrooms,
    size_m2: pf(row.size_m2),
    description: row.description,
    housing_type: row.housing_type,
    images,
    amenities,
    published_at: row.published_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export type ListingFilters = ListingSearch & { total_below?: number };

export class HousingRepository {
  constructor(
    private readonly sql: postgres.Sql,
    private readonly storage: Pick<StorageDriver, 'publicUrl'>,
  ) {}

  /** Loads the images of many options in one query instead of one query per option. */
  private async loadImagesFor(housingIds: string[]): Promise<Map<string, HousingImage[]>> {
    const grouped = new Map<string, HousingImage[]>();
    if (housingIds.length === 0) {
      return grouped;
    }

    const rows = await this.sql<ImageRow[]>`
      SELECT id, housing_id, storage_key, width, height, display_order
      FROM housing_images
      WHERE housing_id = ANY(${this.sql.array(housingIds)}::uuid[])
      ORDER BY housing_id, display_order, id
    `;
    for (const row of rows) {
      const images = grouped.get(row.housing_id) ?? [];
      images.push(toListingImage(this.storage, row));
      grouped.set(row.housing_id, images);
    }
    return grouped;
  }

  /** Loads the amenities of many options in one query instead of one query per option. */
  private async loadAmenitiesFor(housingIds: string[]): Promise<Map<string, Amenity[]>> {
    const grouped = new Map<string, Amenity[]>();
    if (housingIds.length === 0) {
      return grouped;
    }

    const rows = await this.sql<AmenityRow[]>`
      SELECT ha.housing_id, a.id, a.key, a.name, a.category, a.icon
      FROM amenities a
      JOIN housing_amenities ha ON ha.amenity_id = a.id
      WHERE ha.housing_id = ANY(${this.sql.array(housingIds)}::uuid[])
      ORDER BY ha.housing_id, a.name
    `;
    for (const row of rows) {
      const amenities = grouped.get(row.housing_id) ?? [];
      amenities.push({ id: row.id, key: row.key, name: row.name, category: row.category, icon: row.icon });
      grouped.set(row.housing_id, amenities);
    }
    return grouped;
  }

  private async hydrate(rows: HousingRow[]): Promise<HousingOption[]> {
    const housingIds = rows.map((row) => row.id);
    const [images, amenities] = await Promise.all([
      this.loadImagesFor(housingIds),
      this.loadAmenitiesFor(housingIds),
    ]);

    return rows.map((row) =>
      toHousingOption(row, images.get(row.id) ?? [], amenities.get(row.id) ?? []),
    );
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
               l.latitude, l.longitude,
               h.status, h.deposit, to_char(h.available_from, 'YYYY-MM-DD') AS available_from,
               h.published_at, h.created_at, h.updated_at,
               h.owner_id, u.name AS owner_name,
               (SELECT COUNT(*)::int FROM housing_options o
                WHERE o.owner_id = h.owner_id AND o.status = 'published') AS owner_listing_count
        FROM housing_options h
        JOIN locations l ON l.id = h.location_id
        LEFT JOIN users u ON u.id = h.owner_id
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
               l.latitude, l.longitude,
               h.status, h.deposit, to_char(h.available_from, 'YYYY-MM-DD') AS available_from,
               h.published_at, h.created_at, h.updated_at,
               h.owner_id, u.name AS owner_name,
               (SELECT COUNT(*)::int FROM housing_options o
                WHERE o.owner_id = h.owner_id AND o.status = 'published') AS owner_listing_count
        FROM housing_options h
        JOIN locations l ON l.id = h.location_id
        LEFT JOIN users u ON u.id = h.owner_id
        ORDER BY h.created_at DESC
      `;
    }

    return this.hydrate(rows);
  }

  async list(): Promise<HousingOption[]> {
    return this.fetchOptions();
  }

  /** Optional filter conditions; every value is a bound parameter. Build one per query, never share. */
  private searchFilters(p: ListingFilters) {
    return listingFilterSql(this.sql, p);
  }

  /** The sort fragment never comes from raw input; 'commute' is ordered in JS, so SQL uses newest. */
  private orderBy(sort: ListingSort) {
    switch (sort) {
      case 'price_asc':
        return this.sql`(h.rent + h.utilities + h.internet) ASC, h.id`;
      case 'price_desc':
        return this.sql`(h.rent + h.utilities + h.internet) DESC, h.id`;
      case 'size_desc':
        return this.sql`h.size_m2 DESC, h.id`;
      default:
        return this.sql`h.published_at DESC NULLS LAST, h.id`;
    }
  }

  /** Published listings only, filtered, sorted and paged in SQL. */
  async listPublished(
    params: ListingFilters,
  ): Promise<{ items: HousingOption[]; total: number }> {
    const [rows, counts] = await Promise.all([
      this.sql<HousingRow[]>`
        SELECT h.id, h.location_id, h.name,
               h.rent, h.utilities, h.internet,
               h.bedrooms, h.bathrooms, h.size_m2,
               h.description, h.housing_type,
               l.address, l.city, l.postal_code, l.country,
               l.latitude, l.longitude,
               h.status, h.deposit, to_char(h.available_from, 'YYYY-MM-DD') AS available_from,
               h.published_at, h.created_at, h.updated_at,
               h.owner_id, u.name AS owner_name,
               (SELECT COUNT(*)::int FROM housing_options o
                WHERE o.owner_id = h.owner_id AND o.status = 'published') AS owner_listing_count
        FROM housing_options h
        JOIN locations l ON l.id = h.location_id
        LEFT JOIN users u ON u.id = h.owner_id
        WHERE h.status = 'published' ${this.searchFilters(params)}
        ORDER BY ${this.orderBy(params.sort)}
        LIMIT ${params.page_size} OFFSET ${offsetOf(params)}
      `,
      this.sql<{ total: number }[]>`
        SELECT COUNT(*)::int AS total
        FROM housing_options h
        JOIN locations l ON l.id = h.location_id
        WHERE h.status = 'published' ${this.searchFilters(params)}
      `,
    ]);

    return { items: await this.hydrate(rows), total: counts[0]!.total };
  }

  /** Sort expression, its cursor text and the casts for one browse sort; nothing here comes from raw input. */
  private browseOrder(sort: BrowseSort) {
    const sql = this.sql;
    if (sort === 'newest') {
      const expr = sql`COALESCE(h.published_at, h.created_at)`;
      const text = sql`to_char(${expr} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
      return { expr, text, type: sql`timestamptz`, descending: true };
    }
    const expr = sort === 'size_desc' ? sql`h.size_m2` : sql`(h.rent + h.utilities + h.internet)`;
    return { expr, text: sql`${expr}::text`, type: sql`numeric`, descending: sort !== 'price_asc' };
  }

  /** One keyset batch of published listings; next is the position to continue from, null on the last batch. */
  async listPublishedPage(
    filters: ListingFilters,
    { sort, after, limit }: { sort: BrowseSort; after?: BrowseAfter; limit: number },
  ): Promise<{ items: HousingOption[]; total: number; next: BrowseAfter | null }> {
    const sql = this.sql;
    // A fragment per use: postgres.js fragments are not shared between queries.
    const order = () => this.browseOrder(sort);
    const direction = () => (order().descending ? sql`DESC` : sql`ASC`);
    // ::text first, or the driver would round a timestamp key to milliseconds.
    const afterRow = () => {
      if (after === undefined) return sql``;
      const { expr, type, descending } = order();
      return sql`AND (${expr}, h.id) ${descending ? sql`<` : sql`>`} (${after.key}::text::${type}, ${after.id}::uuid)`;
    };
    const [rows, counts] = await Promise.all([
      sql<(HousingRow & { cursor_key: string })[]>`
        SELECT h.id, h.location_id, h.name,
               h.rent, h.utilities, h.internet,
               h.bedrooms, h.bathrooms, h.size_m2,
               h.description, h.housing_type,
               l.address, l.city, l.postal_code, l.country,
               l.latitude, l.longitude,
               h.status, h.deposit, to_char(h.available_from, 'YYYY-MM-DD') AS available_from,
               h.published_at, h.created_at, h.updated_at,
               h.owner_id, u.name AS owner_name,
               (SELECT COUNT(*)::int FROM housing_options o
                WHERE o.owner_id = h.owner_id AND o.status = 'published') AS owner_listing_count,
               ${order().text} AS cursor_key
        FROM housing_options h
        JOIN locations l ON l.id = h.location_id
        LEFT JOIN users u ON u.id = h.owner_id
        WHERE h.status = 'published' ${this.searchFilters(filters)} ${afterRow()}
        ORDER BY ${order().expr} ${direction()}, h.id ${direction()}
        LIMIT ${limit + 1}
      `,
      sql<{ total: number }[]>`
        SELECT COUNT(*)::int AS total
        FROM housing_options h
        JOIN locations l ON l.id = h.location_id
        WHERE h.status = 'published' ${this.searchFilters(filters)}
      `,
    ]);

    const batch = rows.slice(0, limit);
    const last = batch.at(-1);
    return {
      items: await this.hydrate(batch),
      total: counts[0]!.total,
      next: rows.length > limit && last ? { key: last.cursor_key, id: last.id } : null,
    };
  }

  // shortcut: loads every filtered published point; add a SQL distance prefilter when listings reach thousands.
  async listPublishedPoints(
    params: ListingFilters,
  ): Promise<{ id: string; latitude: number; longitude: number }[]> {
    const rows = await this.sql<{ id: string; latitude: string | number; longitude: string | number }[]>`
      SELECT h.id, l.latitude, l.longitude
      FROM housing_options h
      JOIN locations l ON l.id = h.location_id
      WHERE h.status = 'published' ${this.searchFilters(params)}
      ORDER BY ${this.orderBy(params.sort)}
    `;
    return rows.map((r) => ({ id: r.id, latitude: pf(r.latitude), longitude: pf(r.longitude) }));
  }

  async get(id: string): Promise<HousingOption | undefined> {
    const options = await this.fetchOptions(id);
    return options[0];
  }

  /** Loads many options by id in batched queries (used by favorites/collections). */
  async listByIds(ids: string[]): Promise<HousingOption[]> {
    if (ids.length === 0) {
      return [];
    }

    const rows = await this.sql<HousingRow[]>`
      SELECT h.id, h.location_id, h.name,
             h.rent, h.utilities, h.internet,
             h.bedrooms, h.bathrooms, h.size_m2,
             h.description, h.housing_type,
             l.address, l.city, l.postal_code, l.country,
             l.latitude, l.longitude,
             h.status, h.deposit, to_char(h.available_from, 'YYYY-MM-DD') AS available_from,
             h.published_at, h.created_at, h.updated_at,
             h.owner_id, u.name AS owner_name,
             (SELECT COUNT(*)::int FROM housing_options o
              WHERE o.owner_id = h.owner_id AND o.status = 'published') AS owner_listing_count
      FROM housing_options h
      JOIN locations l ON l.id = h.location_id
      LEFT JOIN users u ON u.id = h.owner_id
      WHERE h.id = ANY(${this.sql.array(ids)}::uuid[])
    `;

    return this.hydrate(rows);
  }

  async create(draft: HousingDraft, ownerId: string): Promise<HousingOption> {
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
          (id, location_id, name, rent, utilities, internet, bedrooms, bathrooms, size_m2, description, housing_type, owner_id, status, deposit, available_from)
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
          ${draft.housing_type},
          ${ownerId},
          ${'draft'},
          ${draft.deposit ?? null}::numeric,
          ${draft.available_from ?? null}::date
        )
      `;

      if (draft.amenity_ids?.length) await this.replaceAmenities(tx, housingId, draft.amenity_ids);
    });

    const option = await this.get(housingId);
    return option!;
  }

  /** Partial update: only the given columns change; images, status and owner are never touched; amenities change only when amenity_ids is given. */
  async patch(id: string, fields: ListingPatchFields): Promise<HousingOption | undefined> {
    const { location, amenity_ids, ...columns } = fields;

    const found = await this.sql.begin(async (tx) => {
      const rows =
        Object.keys(columns).length > 0
          ? await tx<{ location_id: string }[]>`
              UPDATE housing_options SET ${tx(columns)}, updated_at = NOW()
              WHERE id = ${id} RETURNING location_id`
          : await tx<{ location_id: string }[]>`
              UPDATE housing_options SET updated_at = NOW()
              WHERE id = ${id} RETURNING location_id`;
      if (rows.length === 0) {
        return false;
      }
      if (location) {
        await tx`UPDATE locations SET ${tx(location)}, updated_at = NOW() WHERE id = ${rows[0]!.location_id}`;
      }
      if (amenity_ids !== undefined) await this.replaceAmenities(tx, id, amenity_ids);
      return true;
    });

    return found ? this.get(id) : undefined;
  }

  /** Replaces all links of a listing; throws on an unknown id so the surrounding sql.begin rolls back. */
  private async replaceAmenities(tx: postgres.TransactionSql, housingId: string, ids: string[]): Promise<void> {
    await tx`DELETE FROM housing_amenities WHERE housing_id = ${housingId}`;
    if (ids.length === 0) return;
    const rows = await tx<{ amenity_id: string }[]>`
      INSERT INTO housing_amenities (housing_id, amenity_id)
      SELECT ${housingId}, a.id FROM amenities a WHERE a.id = ANY(${tx.array(ids)}::uuid[])
      RETURNING amenity_id`;
    const found = new Set(rows.map((r) => r.amenity_id));
    const missing = ids.find((id) => !found.has(id));
    if (missing) throw AppError.badRequest(`Amenity ${missing} was not found.`, 'unknown_amenity');
  }

  async transition(id: string, from: ListingStatus[], to: ListingStatus): Promise<HousingOption | undefined> {
    // Status check and write are one statement so concurrent requests cannot both win.
    const rows =
      to === 'published'
        ? await this.sql<{ id: string }[]>`
            UPDATE housing_options SET status = ${to}, published_at = NOW(), updated_at = NOW()
            WHERE id = ${id} AND status = ANY(${this.sql.array(from)}::text[])
              AND EXISTS (SELECT 1 FROM housing_images WHERE housing_id = ${id}) RETURNING id`
        : await this.sql<{ id: string }[]>`
            UPDATE housing_options SET status = ${to}, updated_at = NOW()
            WHERE id = ${id} AND status = ANY(${this.sql.array(from)}::text[]) RETURNING id`;
    return rows.length === 0 ? undefined : this.get(id);
  }

  /** Returns the storage keys of the deleted listing's images (to remove their files), or undefined when there is no listing. */
  async delete(id: string): Promise<string[] | undefined> {
    return this.sql.begin(async (tx) => {
      const rows = await tx<{ location_id: string }[]>`
        SELECT location_id FROM housing_options WHERE id = ${id} FOR UPDATE
      `;
      const row = rows[0];
      if (!row) {
        return undefined;
      }
      const keys = await tx<{ storage_key: string }[]>`SELECT storage_key FROM housing_images WHERE housing_id = ${id}`;

      await tx`DELETE FROM housing_options WHERE id = ${id}`;
      // Every option owns the location created with it; leaving the location
      // behind would leak a row for every deleted option.
      await tx`DELETE FROM locations WHERE id = ${row.location_id}`;
      return keys.map((k) => k.storage_key);
    });
  }

  /** Runs fn with the listing row locked; undefined when the listing does not exist. */
  private async withListingLock<T>(id: string, fn: (tx: postgres.TransactionSql) => Promise<T>): Promise<T | undefined> {
    const out = await this.sql.begin(async (tx) => {
      const locked = await tx<{ id: string }[]>`SELECT id FROM housing_options WHERE id = ${id} FOR UPDATE`;
      return locked[0] ? fn(tx) : undefined;
    });
    return out as T | undefined;
  }

  async addImage(
    housingId: string,
    image: { id: string; storage_key: string; width: number; height: number; size_bytes: number },
    limit: number,
  ): Promise<HousingImage | 'image_limit' | undefined> {
    return this.withListingLock(housingId, async (tx) => {
      const [c] = await tx<{ n: number; next: number }[]>`
        SELECT COUNT(*)::int AS n, COALESCE(MAX(display_order) + 1, 0)::int AS next
        FROM housing_images WHERE housing_id = ${housingId}`;
      if (c!.n >= limit) return 'image_limit' as const;
      await tx`
        INSERT INTO housing_images (id, housing_id, storage_key, display_order, width, height, size_bytes)
        VALUES (${image.id}, ${housingId}, ${image.storage_key}, ${c!.next}, ${image.width}, ${image.height}, ${image.size_bytes})`;
      return toListingImage(this.storage, { ...image, display_order: c!.next });
    });
  }

  async deleteImage(housingId: string, imageId: string): Promise<string | 'image_not_found' | undefined> {
    return this.withListingLock(housingId, async (tx) => {
      const [gone] = await tx<{ storage_key: string; display_order: number }[]>`
        DELETE FROM housing_images WHERE id = ${imageId} AND housing_id = ${housingId}
        RETURNING storage_key, display_order`;
      if (!gone) return 'image_not_found' as const;
      await tx`
        UPDATE housing_images SET display_order = display_order - 1
        WHERE housing_id = ${housingId} AND display_order > ${gone.display_order}`;
      return gone.storage_key;
    });
  }

  async reorderImages(housingId: string, imageIds: string[]): Promise<HousingImage[] | 'invalid_image_order' | undefined> {
    return this.withListingLock(housingId, async (tx) => {
      const current = new Set((await tx<{ id: string }[]>`SELECT id FROM housing_images WHERE housing_id = ${housingId}`).map((r) => r.id));
      if (imageIds.length !== current.size || new Set(imageIds).size !== imageIds.length || !imageIds.every((i) => current.has(i))) {
        return 'invalid_image_order' as const;
      }
      await tx`
        UPDATE housing_images SET display_order = ord - 1
        FROM unnest(${tx.array(imageIds)}::uuid[]) WITH ORDINALITY AS o(id, ord)
        WHERE housing_images.id = o.id AND housing_images.housing_id = ${housingId}`;
      const rows = await tx<ImageRecord[]>`
        SELECT id, storage_key, width, height, display_order FROM housing_images
        WHERE housing_id = ${housingId} ORDER BY display_order`;
      return rows.map((r) => toListingImage(this.storage, r));
    });
  }

  /** Listings by owner; an undefined owner is reserved for the admin service. */
  async listByOwner(
    ownerId: string | undefined,
    params: PageParams & { status?: ListingStatus },
  ): Promise<{ items: HousingOption[]; total: number }> {
    const sql = this.sql;
    const statusFilter = () => (params.status !== undefined ? sql`AND h.status = ${params.status}` : sql``);
    const [rows, counts] = await Promise.all([
      sql<HousingRow[]>`
        SELECT h.id, h.location_id, h.name,
               h.rent, h.utilities, h.internet,
               h.bedrooms, h.bathrooms, h.size_m2,
               h.description, h.housing_type,
               l.address, l.city, l.postal_code, l.country,
               l.latitude, l.longitude,
               h.status, h.deposit, to_char(h.available_from, 'YYYY-MM-DD') AS available_from,
               h.published_at, h.created_at, h.updated_at,
               h.owner_id, u.name AS owner_name,
               (SELECT COUNT(*)::int FROM housing_options o
                WHERE o.owner_id = h.owner_id AND o.status = 'published') AS owner_listing_count
        FROM housing_options h
        JOIN locations l ON l.id = h.location_id
        LEFT JOIN users u ON u.id = h.owner_id
        WHERE (${ownerId ?? null}::uuid IS NULL OR h.owner_id = ${ownerId ?? null}) ${statusFilter()}
        ORDER BY h.created_at DESC, h.id
        LIMIT ${params.page_size} OFFSET ${offsetOf(params)}
      `,
      sql<{ total: number }[]>`
        SELECT COUNT(*)::int AS total
        FROM housing_options h
        WHERE (${ownerId ?? null}::uuid IS NULL OR h.owner_id = ${ownerId ?? null}) ${statusFilter()}
      `,
    ]);
    return { items: await this.hydrate(rows), total: counts[0]!.total };
  }
}

/** Optional filter conditions; every value is a bound parameter. Shared by housing search and the assistant. */
export function listingFilterSql(sql: postgres.Sql, p: ListingFilters) {
  const b = p.bbox;
  return sql`
    ${p.city !== undefined ? sql`AND lower(l.city) = lower(${p.city}::text)` : sql``}
    ${p.housing_type !== undefined ? sql`AND h.housing_type = ANY(${sql.array(p.housing_type)}::text[])` : sql``}
    ${p.min_rent !== undefined ? sql`AND h.rent >= ${p.min_rent}::numeric` : sql``}
    ${p.max_rent !== undefined ? sql`AND h.rent <= ${p.max_rent}::numeric` : sql``}
    ${p.max_total !== undefined ? sql`AND (h.rent + h.utilities + h.internet) <= ${p.max_total}::numeric` : sql``}
    ${p.bedrooms_min !== undefined ? sql`AND h.bedrooms >= ${p.bedrooms_min}::int` : sql``}
    ${p.min_size_m2 !== undefined ? sql`AND h.size_m2 >= ${p.min_size_m2}::numeric` : sql``}
    ${p.available_by !== undefined ? sql`AND (h.available_from IS NULL OR h.available_from <= ${p.available_by}::date)` : sql``}
    ${p.total_below !== undefined ? sql`AND (h.rent + h.utilities + h.internet) < ${p.total_below}::numeric` : sql``}
    ${p.amenities !== undefined ? sql`AND h.id IN (SELECT ha.housing_id FROM housing_amenities ha JOIN amenities a ON a.id = ha.amenity_id WHERE a.key = ANY(${sql.array(p.amenities)}::text[]) GROUP BY ha.housing_id HAVING COUNT(*) = ${p.amenities.length}::int)` : sql``}
    ${b !== undefined ? sql`AND l.longitude BETWEEN ${b.minLng}::numeric AND ${b.maxLng}::numeric AND l.latitude BETWEEN ${b.minLat}::numeric AND ${b.maxLat}::numeric` : sql``}
  `;
}
