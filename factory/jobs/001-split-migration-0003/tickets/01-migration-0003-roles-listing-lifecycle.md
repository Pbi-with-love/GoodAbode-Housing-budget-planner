# 01: Migration 0003 — user roles and listing lifecycle, idempotent, with backfill
**Blocked by:** none
**ACs:** AC1 (0003 part), AC2, AC3, AC6 (0003 part), AC7
**Files:** create `backend/migrations/0003_user_roles_listing_lifecycle.sql`, create `backend/tests/unit/migrations/migrations.test.ts`
**Done when:**
- [ ] `backend/migrations/0003_user_roles_listing_lifecycle.sql` exists and the 0003 tests below pass
- [ ] `cd backend && npx vitest run` and `npm run build` pass
- [ ] No file under `backend/src/` changed

**Spec:** `factory/jobs/001-split-migration-0003/spec.md`. Design notes are in `grill.md` (Settled and Assumed sections).

**Global constraints:**
- Never run any migration or SQL against `DATABASE_URL` or Supabase. This ticket ships files only.
- The old `0003_roles_housingoptions_housingimages.sql` is not in your worktree. Don't recreate it. Write the new file from this ticket.
- Style reference: `backend/migrations/0002_collections.sql`. It has a header comment and uses `IF NOT EXISTS` with named indexes.
- No new dependencies.

**Review focus** (the test pins each item):
- A rerun after drafts exist must not republish them. Pinned by the order assertion: `DEFAULT 'published'` comes before `SET DEFAULT 'draft'`, and there is no `SET status`.
- An unnamed `CREATE INDEX ON` creates a duplicate index on every rerun. Pinned by the index-count assertion.
- A table name inside a header comment must not trip the "no amenities/housing_images" check. Comments are stripped before the code checks.

## Task 1: Test helpers and 0003 tests

**Interfaces, produced for ticket 02** (top-level helpers in `migrations.test.ts`):
- `read(file: string): string` reads `new URL(\`../../../migrations/${file}\`, import.meta.url)` as UTF-8.
- `code(sql: string): string` returns `sql.replace(/--.*$/gm, '')`.
- `count(s: string, re: RegExp): number` returns `(s.match(re) ?? []).length` (`re` must be global).
- `expectMigrationStyle(file: string): void` runs the AC6 assertions below.

- [ ] **Step 1: Write the failing test** `backend/tests/unit/migrations/migrations.test.ts`. Use vitest globals, which are on in `vitest.config.ts`, and `import { readFileSync } from 'node:fs'`.

```ts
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
```

- [ ] **Step 2: Run it and confirm it fails**
Run: `cd backend && npm ci && npx vitest run tests/unit/migrations`
Expected: FAIL with `ENOENT` for `0003_user_roles_listing_lifecycle.sql`.

- [ ] **Step 3: Create `backend/migrations/0003_user_roles_listing_lifecycle.sql`**
  - Header: `--` lines in the 0002 style. Cover the purpose (API-PLAN-02 §4, §5), "existing listings are backfilled to published with published_at = created_at; new listings default to draft", "safe to run more than once", and `--   psql "$DATABASE_URL" -f backend/migrations/0003_user_roles_listing_lifecycle.sql`.
  - Write the body in this order, between `BEGIN;` and `COMMIT;`:
    1. `ALTER TABLE users` with three `ADD COLUMN IF NOT EXISTS` clauses, exactly as in the test.
    2. A one-line comment explaining why `status` is added with `DEFAULT 'published'`.
    3. `ALTER TABLE housing_options` with five `ADD COLUMN IF NOT EXISTS` clauses: `owner_id`, `status … DEFAULT 'published' CHECK (…)`, `available_from`, `deposit`, `published_at`.
    4. `ALTER TABLE housing_options ALTER COLUMN status SET DEFAULT 'draft';`
    5. `UPDATE housing_options SET published_at = created_at WHERE status = 'published' AND published_at IS NULL;`
    6. The two named `CREATE INDEX IF NOT EXISTS` statements.
  - The regexes match on single spaces and the exact casing above. Write `REFERENCES users (id)` with a space before `(id)`, as in 0002.

- [ ] **Step 4: Run the tests and the build**
Run: `cd backend && npx vitest run && npm run build`
Expected: all tests PASS, tsc exits 0.

- [ ] **Step 5: Commit**
```bash
git add backend/migrations/0003_user_roles_listing_lifecycle.sql backend/tests/unit/migrations/migrations.test.ts
git commit -m "feat: add idempotent migration 0003 for user roles and listing lifecycle"
```
