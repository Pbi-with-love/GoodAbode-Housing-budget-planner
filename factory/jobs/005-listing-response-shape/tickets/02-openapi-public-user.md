# 02: OpenAPI documents PublicUser and the new HousingSummary fields
**Blocked by:** none (independent of 01; same field names)
**ACs:** AC5, AC7 (third command), AC8 (backend part)
**Files:**
- modify `backend/src/openapi.ts` (new `PublicUserSchema` directly above `HousingSummarySchema`; fields inside `HousingSummarySchema` only)
- modify `backend/tests/unit/openapi/openapi.test.ts` (created by job 003)
- modify `README.md:151-158`
**Done when:**
- [ ] `components.schemas.PublicUser` exists with exactly `id, name, avatar_url, listing_count`
- [ ] `HousingSummary` documents `owner, status, deposit, available_from, published_at, created_at, updated_at`
- [ ] `UserSchema`, `ErrorSchema` and every other schema untouched
- [ ] `npm run build` and `npx vitest run` pass in `backend/`

**Goal:** the contract matches §4 `PublicUserSchema` and §5 `ListingSchema` for the fields ticket 01 returns.

**Interfaces:**
- Produces: OpenAPI component `PublicUser`. The const is named `PublicUserSchema` so P2-3's `/api/users/{id}` can reuse it.
- Consumes: wire field names from ticket 01 (`owner`, `status`, `deposit`, `available_from`, `published_at`,
  `created_at`, `updated_at`).

Run `npm ci` in `backend/` first if `node_modules` is missing.

- [ ] **Step 1: Update the failing test** — `backend/tests/unit/openapi/openapi.test.ts`

Job 003's assertion `expect('status' in schema.properties).toBe(false)` is now wrong by design. Replace it with a
positive check, keep its `budget_status` assertion, and add:
```ts
it('documents PublicUser and the listing lifecycle fields', () => {
  const schemas = openApiDocument.components?.schemas as Record<string, any>;
  expect(Object.keys(schemas.PublicUser.properties).sort()).toEqual(['avatar_url', 'id', 'listing_count', 'name']);
  const s = schemas.HousingSummary;
  expect(s.properties.status.enum).toEqual(['draft', 'published', 'rented', 'archived']);
  expect(s.properties.budget_status.enum).toEqual(['no_budget', 'within', 'over']);
  expect(JSON.stringify(s.properties.owner)).toContain('#/components/schemas/PublicUser');
  expect(JSON.stringify(s.properties.owner)).toContain('"nullable":true');
  for (const k of ['deposit', 'available_from', 'published_at']) expect(s.properties[k].nullable).toBe(true);
  expect(s.required).toEqual(expect.arrayContaining(
    ['owner', 'status', 'deposit', 'available_from', 'published_at', 'created_at', 'updated_at']));
});
```

- [ ] **Step 2: Run and see it fail**

Run (in `backend/`): `npx vitest run tests/unit/openapi/openapi.test.ts` → FAIL (`PublicUser` undefined).

- [ ] **Step 3: Implement**

- `PublicUserSchema = registry.register('PublicUser', z.object({ id: uuid, name: string, avatar_url: string().nullable(), listing_count: number().int() }))`,
  copied from API-PLAN-02 §4.
- In `HousingSummarySchema`, in §5 order:
  - after `name`: `owner: PublicUserSchema.nullable()` and `status: z.enum(['draft','published','rented','archived'])`
  - after `internet`: `deposit: z.number().nullable()` and
    `available_from: z.string().nullable().openapi({ description: 'YYYY-MM-DD' })`
  - after `amenities`: `published_at: z.string().nullable()`, `created_at: z.string()`, `updated_at: z.string()`
- README.md, in the paragraph at 151-158: add one sentence. Every option also carries `owner` (public profile
  `id, name, avatar_url, listing_count` or `null`), the lifecycle `status`, `deposit`, `available_from` (YYYY-MM-DD),
  `published_at`, `created_at` and `updated_at`.

- [ ] **Step 4: Run and see it pass**

Run (in `backend/`): `npm run build && npx vitest run` → exit 0, all pass.
Run (repo root): `git diff main -- backend/src/openapi.ts` → hunks only in the new `PublicUserSchema` and inside `HousingSummarySchema`.

- [ ] **Step 5: Commit**

```bash
git add backend/src/openapi.ts backend/tests/unit/openapi/openapi.test.ts README.md
git commit -m "docs: document PublicUser and listing lifecycle fields in OpenAPI"
```
