# 01: Housing reads return owner, lifecycle status, deposit and dates
**Blocked by:** none
**ACs:** AC1, AC2, AC3, AC4, AC7, AC8 (backend part)
**Files:**
- modify `backend/src/modules/housing/housing.model.ts` (types only; `summarize()` body unchanged)
- modify `backend/src/modules/housing/housing.repository.ts` (`HousingRow`, `toHousingOption`, the 3 housing SELECTs in `fetchOptions` and `listByIds`)
- create `backend/tests/unit/housing/housing.repository.test.ts`
- modify `backend/tests/unit/housing/housing.model.test.ts`
**Done when:**
- [ ] `list()`, `get()`, `listByIds()` return `owner`, `status`, `deposit`, `available_from`, `published_at`, `created_at`, `updated_at`
- [ ] `summarize()` output has both lifecycle `status` and `budget_status`
- [ ] INSERT/UPDATE/DELETE SQL, `loadImagesFor` and `loadAmenitiesFor` untouched
- [ ] `npm run build` and `npx vitest run` pass in `backend/`; the AC7 commands print nothing

**Goal:** API-PLAN-02 §5 `ListingSchema` fields on every existing housing read.

Line numbers below are from the integrate_backend checkout. On main, job 003 has renamed `status` → `budget_status` in
`housing.model.ts` and its test, so read the files from the worktree. Run `npm ci` in `backend/` first if `node_modules` is missing.

**Interfaces:**
- Produces (housing.model.ts, exported):
  - `export type ListingStatus = 'draft' | 'published' | 'rented' | 'archived';`
  - `export interface PublicUser { id: string; name: string; avatar_url: string | null; listing_count: number; }`
  - `HousingOption` gains `owner: PublicUser | null; status: ListingStatus; deposit: number | null;
    available_from: string | null; published_at: string | null; created_at: string; updated_at: string;`.
    Put them in §5 order: `owner`, `status` after `name`; `deposit`, `available_from` after `internet`; the three
    timestamps after `amenities`.
  - `HousingSummary` (extends `HousingOption`) inherits them, and ticket 02 documents them in OpenAPI.
- Consumes: DB columns from job 001's `0003_user_roles_listing_lifecycle.sql` (never run it).

- [ ] **Step 1: Write the failing repository test** — `backend/tests/unit/housing/housing.repository.test.ts`
  (vitest globals, same import style as the other unit tests)

Fake `sql`: a tagged-template function that pushes `strings.join('?')` into `queries`. It returns `[]` when the text
contains `FROM housing_images` or `FROM amenities`, and `rows` otherwise. It also has `array: (v: unknown[]) => v`.
Cast it with `as unknown as postgres.Sql` and pass it to `new HousingRepository(sql)`.

Base row (`HousingRow` keys plus the new ones): `id 'h1'`, `location_id 'l1'`, `name`, `rent '650.00'`,
`utilities '0'`, `internet '0'`, `bedrooms 1`, `bathrooms 1`, `size_m2 '30'`, `description null`,
`housing_type 'studio'`, location columns, `status 'published'`, `deposit '650.00'`, `available_from '2027-01-01'`,
`published_at new Date('2026-01-03T00:00:00Z')`, `created_at new Date('2026-01-02T03:04:05Z')`,
`updated_at new Date('2026-01-02T03:04:05Z')`, `owner_id 'u1'`, `owner_name 'Aino'`, `owner_listing_count 3`.

Tests:
- `it('maps lifecycle fields and the public owner')` (AC1): `const [option] = await repo.list();` then
  ```ts
  expect(option.status).toBe('published');
  expect(option.deposit).toBe(650);
  expect(option.available_from).toBe('2027-01-01');
  expect(option.owner).toEqual({ id: 'u1', name: 'Aino', avatar_url: null, listing_count: 3 });
  expect(JSON.parse(JSON.stringify(option)).created_at).toBe('2026-01-02T03:04:05.000Z');
  ```
- `it('maps a listing without owner, deposit or dates')` (AC2): row with `owner_id`, `owner_name`, `deposit`,
  `available_from`, `published_at` set to `null` →
  `expect(option).toMatchObject({ owner: null, deposit: null, available_from: null, published_at: null })`.
- `it('get and listByIds return the same fields')` (AC3): `await repo.get('h1')` and `(await repo.listByIds(['h1']))[0]`
  each `toEqual` the `list()` result.
- `it('selects the owner without private user columns')` (AC3): after calling `list()`, `get('h1')` and
  `listByIds(['h1'])`, take the captured queries that contain `FROM housing_options`. There must be 3, and each must:
  ```ts
  expect(q).toContain('LEFT JOIN users u ON u.id = h.owner_id');
  expect(q).toContain("to_char(h.available_from, 'YYYY-MM-DD')");
  expect(q).toContain("status = 'published'");
  expect(q).not.toMatch(/\b(email|password_hash|phone|avatar_key|role)\b/);
  ```

- [ ] **Step 2: Update the model test** — `backend/tests/unit/housing/housing.model.test.ts`

`makeOption()` gains `owner: null, status: 'published', deposit: null, available_from: null, published_at: null,
created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z'`. Every `expect('status' in result).toBe(false)`
that job 003 added becomes `expect(result.status).toBe('published')`. Add (AC4):
```ts
it('keeps the lifecycle status next to budget_status', () => {
  const result = summarize(makeOption({ status: 'published' }), 1000);
  expect(result.status).toBe('published');
  expect(result.budget_status).toBe('within');
});
```
Don't introduce the text `option.status` or `value.status` anywhere (job 003's AC6 grep watches it); use `result.status`.

- [ ] **Step 3: Run and see them fail**

Run (in `backend/`): `npx vitest run tests/unit/housing/housing.repository.test.ts tests/unit/housing/housing.model.test.ts`
Expected: the repository tests FAIL (`status`/`owner` undefined, SQL lacks the join). The model test may already pass
because `summarize()` spreads. That is fine; it pins the no-collision rule.

- [ ] **Step 4: Implement**

- housing.model.ts: the Interfaces types above. `summarize()` is not edited.
- housing.repository.ts:
  - `HousingRow` gains `status: ListingStatus; deposit: string | number | null; available_from: string | null;
    published_at: string | null; created_at: string; updated_at: string; owner_id: string | null;
    owner_name: string | null; owner_listing_count: number;`.
  - In each of the 3 housing SELECTs add these columns:
    `h.status, h.deposit, to_char(h.available_from, 'YYYY-MM-DD') AS available_from, h.published_at, h.created_at,
    h.updated_at, h.owner_id, u.name AS owner_name,
    (SELECT COUNT(*)::int FROM housing_options o WHERE o.owner_id = h.owner_id AND o.status = 'published') AS owner_listing_count`.
    Also add `LEFT JOIN users u ON u.id = h.owner_id` after the `locations` join. WHERE and ORDER BY are unchanged.
  - `toHousingOption`: `deposit: row.deposit === null ? null : pf(row.deposit)`. `owner` is `null` when
    `row.owner_id === null`, otherwise `{ id: row.owner_id, name: row.owner_name!, avatar_url: null, listing_count: row.owner_listing_count }`.
    The other fields are copied from the row. Put the comment
    `// shortcut: avatar_url is null until the phase-4 media pipeline adds MEDIA_BASE_URL` on `avatar_url`.

- [ ] **Step 5: Run and see them pass**

Run (in `backend/`): `npm run build && npx vitest run` → tsc exit 0, all tests pass.
Run (repo root), each must print nothing:
`rg -n "\bu\.(email|password_hash|phone|avatar_key|role)\b" backend/src/modules/housing`
`git diff main -- backend/src/modules/housing/housing.repository.ts | rg "^[+-].*\b(INSERT|UPDATE|DELETE)\b"`

- [ ] **Step 6: Commit**

```bash
git add backend/src/modules/housing/housing.model.ts backend/src/modules/housing/housing.repository.ts backend/tests/unit/housing/housing.repository.test.ts backend/tests/unit/housing/housing.model.test.ts
git commit -m "feat: return listing owner, lifecycle status, deposit and dates on housing reads"
```
