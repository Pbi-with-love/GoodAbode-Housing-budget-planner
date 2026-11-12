/**
 * Attaches the bundled demo photos (scripts/demo-images.ts) to the seeded demo
 * listings. Idempotent: listings without a picture get one row, and existing
 * rows are refreshed with the current dimensions/byte size.
 *
 *   cd backend && npm run seed:demo-images
 */
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { DEMO_PHOTOS, IMAGE_SIZES, ensureDemoImages, localImageMeta, mediaRoot, variantPath } from './demo-images.js';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set.');

const sql = postgres(url, { max: 1, ssl: /supabase|render|neon/.test(url) ? 'require' : false });
const base = (process.env.MEDIA_BASE_URL ?? '/media').replace(/\/+$/, '');

const inserted: string[] = [];
const refreshed: string[] = [];
const skipped: string[] = [];
const missing: string[] = [];

try {
  await ensureDemoImages();

  for (const photo of DEMO_PHOTOS) {
    const [listing] = await sql<{ id: string }[]>`
      SELECT id FROM housing_options WHERE name = ${photo.listing} ORDER BY created_at LIMIT 1`;
    if (!listing) {
      missing.push(photo.listing);
      continue;
    }

    const { width, height, bytes } = await localImageMeta(photo);
    const [{ count }] = await sql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM housing_images WHERE housing_id = ${listing.id}`;

    if (count > 0) {
      const updated = await sql`
        UPDATE housing_images
        SET width = ${width}, height = ${height}, size_bytes = ${bytes.large}
        WHERE housing_id = ${listing.id} AND storage_key = ${photo.key}
        RETURNING id`;
      (updated.length > 0 ? refreshed : skipped).push(photo.listing);
      continue;
    }

    await sql`
      INSERT INTO housing_images (id, housing_id, storage_key, width, height, size_bytes, display_order)
      VALUES (${randomUUID()}, ${listing.id}, ${photo.key}, ${width}, ${height}, ${bytes.large}, 0)`;
    inserted.push(`${photo.listing} → ${base}/${photo.key}-${'medium' as keyof typeof IMAGE_SIZES}.webp`);
  }
} finally {
  await sql.end();
}

console.log('media root:', mediaRoot());
console.log('inserted:', inserted.length);
for (const line of inserted) console.log('  +', line);
if (refreshed.length) console.log('refreshed:', refreshed.length, refreshed.join(', '));
if (skipped.length) console.log('no row for these storage keys:', skipped.join(', '));
if (missing.length) console.log('demo listing not found:', missing.join(', '));
console.log('variants on disk:', Object.keys(IMAGE_SIZES).join('/'), 'at', variantPath('listings/demo/tammela-1', 'thumb'));
