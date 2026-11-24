import { readFileSync } from 'node:fs';

// Text checks only: these migrations are applied by hand, never from tests.
function read(file: string): string {
  return readFileSync(new URL(`../../../migrations/${file}`, import.meta.url), 'utf8');
}

function code(sql: string): string {
  return sql.replace(/--.*$/gm, '');
}

function count(s: string, re: RegExp): number {
  return (s.match(re) ?? []).length;
}

function expectMigrationStyle(file: string): void {
  const raw = read(file);
  const sql = code(raw);
  expect(raw).toContain(`psql "$DATABASE_URL" -f backend/migrations/${file}`);
  expect(sql.trim().startsWith('BEGIN;')).toBe(true);
  expect(sql.trim().endsWith('COMMIT;')).toBe(true);
  expect(count(sql, /ADD COLUMN/g)).toBe(count(sql, /ADD COLUMN IF NOT EXISTS/g));
  expect(count(sql, /CREATE INDEX/g)).toBe(count(sql, /CREATE INDEX IF NOT EXISTS \w+\s+ON/g));
}

describe('0003_user_roles_listing_lifecycle.sql', () => {
  const FILE = '0003_user_roles_listing_lifecycle.sql';
  it('follows the idempotent migration style', () => expectMigrationStyle(FILE));

  it('adds role, phone and avatar_key to users', () => {
    const sql = code(read(FILE));
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'tenant'\s+CHECK \(role IN \('tenant', 'landlord', 'admin'\)\)/);
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS phone text/);
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS avatar_key text/);
  });

  it('adds the listing lifecycle columns to housing_options', () => {
    const sql = code(read(FILE));
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS owner_id uuid REFERENCES users \(id\) ON DELETE SET NULL/);
    expect(sql).toMatch(/CHECK \(status IN \('draft', 'published', 'rented', 'archived'\)\)/);
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS available_from date/);
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS deposit numeric CHECK \(deposit >= 0\)/);
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS published_at timestamptz/);
    expect(sql).toMatch(/CREATE INDEX IF NOT EXISTS housing_options_status_type_rent_idx\s+ON housing_options \(status, housing_type, rent\)/);
    expect(sql).toMatch(/CREATE INDEX IF NOT EXISTS housing_options_owner_id_idx\s+ON housing_options \(owner_id\)/);
  });

  it('backfills existing listings to published only on the first run', () => {
    const sql = code(read(FILE));
    const addPublished = sql.search(/ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'published'/);
    const setDraft = sql.search(/ALTER COLUMN status SET DEFAULT 'draft'/);
    const backfill = sql.search(/SET published_at = created_at\s+WHERE status = 'published' AND published_at IS NULL/);
    expect(addPublished).toBeGreaterThan(-1);
    expect(setDraft).toBeGreaterThan(addPublished);
    expect(backfill).toBeGreaterThan(setDraft);
    expect(sql).not.toMatch(/SET status\s*=/); // a status UPDATE would republish drafts on rerun
  });

  it('leaves amenities and images to 0004/0005', () => {
    expect(code(read(FILE))).not.toMatch(/\bamenities\b|\bhousing_images\b/);
  });
});

describe('0004_amenity_catalogue.sql', () => {
  const FILE = '0004_amenity_catalogue.sql';
  it('follows the idempotent migration style', () => expectMigrationStyle(FILE));
  it('no longer carries the do-not-apply header', () => expect(read(FILE)).not.toContain('Do not apply'));

  it('adds key, category and icon to amenities only', () => {
    const sql = code(read(FILE));
    expect(sql).toMatch(/ALTER TABLE amenities\s+ADD COLUMN IF NOT EXISTS key text,\s+ADD COLUMN IF NOT EXISTS category text,\s+ADD COLUMN IF NOT EXISTS icon text;/);
    expect(sql).not.toMatch(/\busers\b|\bhousing_options\b|\bhousing_images\b/);
  });

  it('backfills key and category before setting NOT NULL', () => {
    const sql = code(read(FILE));
    const backfillKey = sql.search(/UPDATE amenities a\s+SET key =/);
    const backfillCat = sql.search(/UPDATE amenities SET category = 'basic' WHERE category IS NULL;/);
    const notNullKey = sql.search(/ALTER COLUMN key SET NOT NULL/);
    const notNullCat = sql.search(/ALTER COLUMN category SET NOT NULL/);
    expect(backfillKey).toBeGreaterThan(-1);
    expect(notNullKey).toBeGreaterThan(backfillKey);
    expect(notNullCat).toBeGreaterThan(backfillCat);
    expect(sql).toMatch(/row_number\(\) OVER \(PARTITION BY base ORDER BY created_at, id\)/);
    expect(sql).toMatch(/coalesce\(nullif\(s\.base, ''\), 'amenity'\) \|\| '_' \|\| left\(replace\(s\.id::text, '-', ''\), 8\)/);
    expect(sql).toMatch(/ALTER COLUMN category SET DEFAULT 'basic'/);
  });

  it('adds UNIQUE and CHECK constraints, each preceded by DROP IF EXISTS', () => {
    const sql = code(read(FILE));
    expect(sql).toMatch(/ADD CONSTRAINT amenities_key_key UNIQUE \(key\)/);
    expect(sql).toMatch(/ADD CONSTRAINT amenities_key_format CHECK \(key ~ '\^\[a-z0-9_\]\+\$'\)/);
    expect(sql).toMatch(/ADD CONSTRAINT amenities_category_check CHECK \(category IN \('basic', 'kitchen', 'building', 'outdoor', 'safety'\)\)/);
    expect(count(sql, /ADD CONSTRAINT/g)).toBe(3);
    expect(count(sql, /DROP CONSTRAINT IF EXISTS/g)).toBe(3);
  });

  it('installs a rerun-safe BEFORE INSERT trigger that fills key', () => {
    const sql = code(read(FILE));
    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION amenity_key_from_name\(p_name text, p_id uuid\)/);
    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION amenities_set_key\(\)/);
    expect(sql).toMatch(/IF NEW\.key IS NULL THEN\s+NEW\.key := amenity_key_from_name\(NEW\.name, NEW\.id\);/);
    expect(sql).toMatch(/DROP TRIGGER IF EXISTS amenities_set_key ON amenities;\s+CREATE TRIGGER amenities_set_key\s+BEFORE INSERT ON amenities/);
  });
});

describe('0005_housing_image_metadata.sql', () => {
  const FILE = '0005_housing_image_metadata.sql';
  it('follows the idempotent migration style', () => expectMigrationStyle(FILE));
  it('is applied with job 024 and points to 0006', () => {
    expect(read(FILE)).not.toContain('Do not apply');
    expect(read(FILE)).toContain('0006_drop_legacy_image_urls.sql');
  });

  it('renames image_url to storage_key only while image_url exists', () => {
    const sql = code(read(FILE));
    expect(sql).toMatch(/IF EXISTS \(\s*SELECT 1 FROM information_schema\.columns\s+WHERE table_schema = 'public' AND table_name = 'housing_images' AND column_name = 'image_url'\s*\) THEN\s+ALTER TABLE housing_images RENAME COLUMN image_url TO storage_key;/);
  });

  it('adds width, height and size_bytes to housing_images only', () => {
    const sql = code(read(FILE));
    for (const column of ['width', 'height', 'size_bytes']) {
      expect(sql).toMatch(new RegExp(`ADD COLUMN IF NOT EXISTS ${column} int`));
    }
    expect(sql).not.toMatch(/\busers\b|\bhousing_options\b|\bamenities\b/);
  });
});

describe('0006_drop_legacy_image_urls.sql', () => {
  const FILE = '0006_drop_legacy_image_urls.sql';
  it('follows the idempotent migration style', () => expectMigrationStyle(FILE));
  it('only deletes housing_images rows without a listings/ key', () => {
    const sql = code(read(FILE));
    expect(sql).toMatch(/DELETE FROM housing_images\s+WHERE storage_key NOT LIKE 'listings\/%';/);
    expect(count(sql, /;/g)).toBe(3); // BEGIN; DELETE; COMMIT;
    expect(sql).not.toMatch(/\busers\b|\bhousing_options\b|\bamenities\b|DROP|ALTER/);
  });
  it('says it runs after 0005', () => expect(read(FILE)).toContain('0005_housing_image_metadata.sql'));
});

describe('0007_assistant.sql', () => {
  const FILE = '0007_assistant.sql';
  const TABLES = ['assistant_knowledge_chunks', 'assistant_listing_chunks', 'assistant_conversations', 'assistant_messages'];

  it('follows the idempotent migration style', () => expectMigrationStyle(FILE));

  it('enables pgvector in the extensions schema', () => {
    expect(code(read(FILE))).toMatch(/CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions/);
  });

  it('creates the four assistant tables', () => {
    const sql = code(read(FILE));
    for (const t of TABLES) expect(sql).toMatch(new RegExp(`CREATE TABLE IF NOT EXISTS ${t}\\b`));
  });

  it('stores 1536-dimension vectors', () => {
    expect(count(code(read(FILE)), /extensions\.vector\(1536\)/g)).toBe(2);
  });

  it('cascades listing and user deletes', () => {
    const sql = code(read(FILE));
    expect(sql).toContain('REFERENCES housing_options (id) ON DELETE CASCADE');
    expect(sql).toContain('REFERENCES users (id) ON DELETE CASCADE');
    expect(sql).toContain('REFERENCES assistant_conversations (id) ON DELETE CASCADE');
  });

  it('has english full-text columns with GIN indexes', () => {
    const sql = code(read(FILE));
    expect(count(sql, /to_tsvector\('english'/g)).toBe(2);
    expect(count(sql, /USING gin/gi)).toBe(2);
  });

  it('has no HNSW index yet', () => {
    expect(code(read(FILE))).not.toMatch(/hnsw/i);
    expect(read(FILE)).toContain('iterative_scan');
  });

  it('constrains message role and status', () => {
    const sql = code(read(FILE));
    expect(sql).toMatch(/CHECK \(role IN \('user',\s*'assistant'\)\)/);
    expect(sql).toMatch(/CHECK \(status IN \('complete',\s*'streaming',\s*'stopped',\s*'failed'\)\)/);
  });

  it('keeps knowledge chunks unique per source', () => {
    expect(code(read(FILE))).toMatch(/UNIQUE \(source, chunk_index\)/);
  });
});
