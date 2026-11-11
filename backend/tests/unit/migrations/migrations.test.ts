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
