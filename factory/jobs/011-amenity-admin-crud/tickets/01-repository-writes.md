# 01: Amenities repository write methods
**Blocked by:** none
**ACs:** AC8 (SQL part), AC12
**Files:**
- modify `backend/src/modules/amenities/amenities.model.ts`
- modify `backend/src/modules/amenities/amenities.repository.ts`
- modify `backend/tests/unit/amenities/amenities.repository.test.ts`
**Done when:**
- [ ] `get`, `create`, `update`, `delete` exist with the signatures below and their tests pass
- [ ] `delete` runs in `this.sql.begin`, locks the row `FOR UPDATE` before checking `housing_amenities`, and never issues `DELETE` when a link exists
- [ ] `npm run build` and `npx vitest run` pass in `backend/`

Spec: `factory/jobs/011-amenity-admin-crud/spec.md`. Worktree has no `node_modules`: run `npm ci` in `backend/` first.

**Interfaces:**
- Produces (model): `export type AmenityInput = Omit<Amenity, 'id'>;` and `export type AmenityFields = Pick<Amenity, 'name' | 'category' | 'icon'>;`
- Produces (repository, class `AmenitiesRepository`):
  - `get(id: string): Promise<Amenity | undefined>`
  - `create(input: AmenityInput): Promise<Amenity>`
  - `update(id: string, fields: AmenityFields): Promise<Amenity | undefined>`
  - `delete(id: string): Promise<'deleted' | 'in_use' | 'not_found'>`
- Every SELECT/RETURNING lists exactly `id, key, name, category, icon`.

- [ ] **Step 1: Write failing tests** in `amenities.repository.test.ts` (same mocked-`sql` style as the existing `list` test; for `delete` mock `sql.begin = vi.fn(async (fn) => fn(tx))` with `tx = vi.fn()`):
  - `get returns the first row or undefined`: `sql` resolves `[row]` → `row`; resolves `[]` → `undefined`; SQL text contains `WHERE id =`.
  - `create inserts with a generated id and returns the row`: SQL text matches `/INSERT INTO amenities/` and `/RETURNING id, key, name, category, icon/`; values passed include `'wifi'`, `'WiFi'`, `'basic'`, `null`.
  - `update sets name, category, icon and updated_at`: SQL text matches `/UPDATE amenities/`, `/updated_at = NOW\(\)/`, `/RETURNING id, key, name, category, icon/`; `[]` → `undefined`.
  - `delete returns not_found when the row is missing`: `tx` resolves `[]` once → `'not_found'`, `tx` called once, first SQL text matches `/FOR UPDATE/`.
  - `delete returns in_use and does not delete when a link exists`: `tx` resolves `[{ id }]`, then `[{ used: true }]` → `'in_use'`; no `tx` call text matches `/DELETE FROM amenities/`.
  - `delete deletes an unlinked amenity`: `tx` resolves `[{ id }]`, `[{ used: false }]`, `[]` → `'deleted'`; second call text matches `/housing_amenities/`; third matches `/DELETE FROM amenities/`.

- [ ] **Step 2: Run** `npx vitest run tests/unit/amenities/amenities.repository.test.ts` → FAIL (methods missing).

- [ ] **Step 3: Implement** the four methods and the two model types.
  - `create`: id from `crypto.randomUUID()` (as `collections.repository.ts`); key is supplied so the 0004 trigger is a no-op.
  - `delete`: mirror `HousingRepository.delete` (`sql.begin` + `FOR UPDATE`). Order: `SELECT id FROM amenities WHERE id = $1 FOR UPDATE` → none: `'not_found'`; `SELECT EXISTS (SELECT 1 FROM housing_amenities WHERE amenity_id = $1) AS used` → true: `'in_use'`; `DELETE FROM amenities WHERE id = $1` → `'deleted'`. One-line comment on the why: the FK cascades, so the row lock is what makes the in-use check safe.
  - No error mapping here; Postgres errors propagate.

- [ ] **Step 4: Run** the same test file → PASS, then `npm run build`.

- [ ] **Step 5: Commit** `feat: amenities repository get/create/update/delete`
