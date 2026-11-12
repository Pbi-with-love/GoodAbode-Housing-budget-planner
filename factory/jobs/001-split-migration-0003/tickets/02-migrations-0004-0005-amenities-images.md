# 02: Unapplied migrations 0004 (amenity catalogue) and 0005 (image metadata)
**Blocked by:** 01
**ACs:** AC1, AC4, AC5, AC6, AC7
**Files:** create `backend/migrations/0004_amenity_catalogue.sql`, create `backend/migrations/0005_housing_image_metadata.sql`, modify `backend/tests/unit/migrations/migrations.test.ts`
**Done when:**
- [ ] `ls backend/migrations` shows exactly `0002_collections.sql`, `0003_user_roles_listing_lifecycle.sql`, `0004_amenity_catalogue.sql`, `0005_housing_image_metadata.sql`
- [ ] The 0004 and 0005 tests below pass. `cd backend && npx vitest run` and `npm run build` pass.
- [ ] No file under `backend/src/` changed

**Spec:** `factory/jobs/001-split-migration-0003/spec.md` (Assumed 7 and 8 in `grill.md`).

**Global constraints:**
- Never run any migration or SQL against `DATABASE_URL` or Supabase.
- Move the old changes as they are. No amenity `key` backfill, no NOT NULL, no category CHECK, and no conversion of legacy image rows. Those belong to phases 3 and 4.
- No new dependencies.

**Review focus:**
- A second run of 0005 would fail on a bare `RENAME`. Pinned: the rename sits inside an `IF EXISTS (… information_schema.columns …)` guard.
- If 0005 is applied early, `housing.repository.ts:93` breaks. Pinned: the header must contain `Do not apply`.
- `key text NOT NULL` would break the v1 inserts at `housing.repository.ts:262,340`. Pinned: the test asserts `key` has no `NOT NULL`.

## Task 1: 0004 and 0005 with tests

**Interfaces, consumed from ticket 01:** `read`, `code`, `count` and `expectMigrationStyle(file)` in `migrations.test.ts`.

- [ ] **Step 1: Add the failing tests** to `backend/tests/unit/migrations/migrations.test.ts`.

```ts
describe('0004_amenity_catalogue.sql', () => {
  const FILE = '0004_amenity_catalogue.sql';
  it('follows the idempotent migration style', () => expectMigrationStyle(FILE));
  it('warns that it waits for phase 3', () => expect(read(FILE)).toContain('Do not apply'));

  it('adds key, category and icon to amenities only', () => {
    const sql = code(read(FILE));
    expect(sql).toMatch(/ALTER TABLE amenities/);
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS key text UNIQUE/);
    expect(sql).not.toMatch(/key text[^,;]*NOT NULL/); // v1 inserts amenities without a key
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS category text/);
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS icon text/);
    expect(sql).not.toMatch(/\busers\b|\bhousing_options\b|\bhousing_images\b/);
  });
});

describe('0005_housing_image_metadata.sql', () => {
  const FILE = '0005_housing_image_metadata.sql';
  it('follows the idempotent migration style', () => expectMigrationStyle(FILE));
  it('warns that it waits for phase 4', () => expect(read(FILE)).toContain('Do not apply'));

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
```

- [ ] **Step 2: Run them and confirm they fail**
Run: `cd backend && npx vitest run tests/unit/migrations`
Expected: the 0003 tests PASS. The 0004 and 0005 tests FAIL with `ENOENT`.

- [ ] **Step 3: Create `backend/migrations/0004_amenity_catalogue.sql`**
  - Header comment:
    - purpose: amenity catalogue (API-PLAN-02 §6, §8 phase 3)
    - `Do not apply before the phase-3 amenity code ships; that job may still amend this file (key backfill, NOT NULL, category CHECK).`
    - `safe to run more than once`
    - the `psql "$DATABASE_URL" -f backend/migrations/0004_amenity_catalogue.sql` line
  - Body: `BEGIN;`, then one `ALTER TABLE amenities` with three `ADD COLUMN IF NOT EXISTS` clauses (`key text UNIQUE`, `category text`, `icon text`), then `COMMIT;`.

- [ ] **Step 4: Create `backend/migrations/0005_housing_image_metadata.sql`**
  - Header comment:
    - purpose: image storage keys and metadata (API-PLAN-02 §7, §8 phase 4)
    - `Do not apply before phase-4 code stops reading housing_images.image_url (housing.repository.ts); existing rows keep their v1 URLs in storage_key until that job handles them.`
    - `safe to run more than once`
    - the `psql` line
  - Body, between `BEGIN;` and `COMMIT;`:
    1. A `DO $$ BEGIN IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'housing_images' AND column_name = 'image_url') THEN ALTER TABLE housing_images RENAME COLUMN image_url TO storage_key; END IF; END $$;` block.
       - Keep the `WHERE … column_name = 'image_url'` condition on one line, with single spaces.
       - Line breaks are allowed only after `(`, before `WHERE`, before `)` and after `THEN`. The test regex allows whitespace only there.
    2. `ALTER TABLE housing_images` with `ADD COLUMN IF NOT EXISTS` for `width int`, `height int` and `size_bytes int`.
  - Don't put `--` inside the `DO` block. The test's comment stripper would eat the rest of that line.

- [ ] **Step 5: Run the tests, the build and the listing check**
Run: `cd backend && npx vitest run && npm run build && ls migrations`
Expected: all tests PASS, tsc exits 0, and `ls` prints exactly the four files listed under Done when.

- [ ] **Step 6: Commit**
```bash
git add backend/migrations/0004_amenity_catalogue.sql backend/migrations/0005_housing_image_metadata.sql backend/tests/unit/migrations/migrations.test.ts
git commit -m "feat: add unapplied migrations 0004 (amenity catalogue) and 0005 (image metadata)"
```
