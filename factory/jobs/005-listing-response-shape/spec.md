# Listing response shape: lifecycle status, owner, deposit, dates (P2-2)

## Problem
Housing summaries only carry the v1 fields. API-PLAN-02 §5 `ListingSchema` adds `owner` (a §4 `PublicUser` or
null), the lifecycle `status`, `deposit`, `available_from`, `published_at`, `created_at` and `updated_at`. Job 001's
migration `0003_user_roles_listing_lifecycle.sql` adds the columns (`created_at`/`updated_at` already exist), but no
SELECT reads them. Job 003 freed the `status` key by renaming the budget field to `budget_status`.

## Proposed behaviour
Every housing summary the API already returns gets seven more keys. That covers `GET/POST/PUT /api/housing-option`,
`GET /api/favorites` and `GET /api/collections/{id}/items`. Nothing is renamed or removed, and no endpoint, route,
status code or write path changes.

| Key | Value | Source |
| --- | --- | --- |
| `owner` | `{ id, name, avatar_url, listing_count }` or `null` when `owner_id` is NULL | §4 `PublicUserSchema`, §5 |
| `status` | `'draft' \| 'published' \| 'rented' \| 'archived'` | §5 |
| `deposit` | number or `null` | §5 |
| `available_from` | `'YYYY-MM-DD'` or `null` | §5 |
| `published_at` | ISO 8601 timestamp or `null` | §5 |
| `created_at`, `updated_at` | ISO 8601 timestamp | §5 |

Rules (reasons are in grill.md):
- `owner.listing_count` is the number of that owner's **published** listings (§4 `/api/users/{id}/listings`, §1 no-leak rule).
- `owner.avatar_url` is always `null` for now: nothing writes `avatar_key` before phase 4. The SELECT never reads
  `users.email`, `password_hash`, `phone`, `role` or `avatar_key`.
- `available_from` is formatted in SQL (`to_char(h.available_from, 'YYYY-MM-DD')`), because postgres.js would turn a
  `date` into a midnight-UTC timestamp.
- Timestamps pass through as postgres.js `Date`s and serialize to ISO 8601, as `collections.repository.ts` does.
- `summarize()` is unchanged. It spreads the option, so `status` (lifecycle) and `budget_status` (budget) sit side by side.

Backend changes:
- `housing.model.ts`: `ListingStatus`, `PublicUser`, and the seven fields on `HousingOption`.
- `housing.repository.ts`: `HousingRow`, `toHousingOption`, and the three SELECTs in `fetchOptions` (×2) and
  `listByIds`, which gain `LEFT JOIN users u ON u.id = h.owner_id` and a correlated published-count subquery.
- `openapi.ts`: a registered `PublicUser` component and the seven fields in `HousingSummarySchema`.
- README.md:151-158: one sentence naming the new fields.

Frontend: no code change. `isHousingOption` ignores keys it doesn't know, and on main it checks `budget_status`, not
`status`. One parser test pins that.

## Out of scope
- Visibility rules (hiding drafts), ownership checks, `/api/listings`, `/api/users/{id}`, pagination (P2-3 and later).
- Write paths: v1 create/update don't set `owner_id`/`status`/`deposit`/`available_from` (P1-5). INSERT/UPDATE SQL
  is untouched.
- `avatar_url` from `avatar_key`, `MEDIA_BASE_URL`, image `urls`, amenity `key/category/icon` (phases 3–4).
- Frontend types, UI display of the new fields.
- Job 004's files: `backend/src/modules/auth/**`, `backend/src/middleware/authenticate.ts`, `backend/src/server.ts`,
  `backend/src/config.ts`. Also `backend/migrations/**`.
- Running any SQL or migration.

## Acceptance criteria
- [ ] AC1: Through a fake `sql`, `HousingRepository.list()` maps a row with
  `status 'published'`, `deposit '650.00'`, `available_from '2027-01-01'`, `owner_id 'u1'`, `owner_name 'Aino'`,
  `owner_listing_count 3`, and `Date` values for `published_at/created_at/updated_at` to an option with
  `status: 'published'`, `deposit: 650`, `available_from: '2027-01-01'`,
  `owner` deep-equal to `{ id: 'u1', name: 'Aino', avatar_url: null, listing_count: 3 }`. After
  `JSON.parse(JSON.stringify(option))`, `created_at` is `'2026-01-02T03:04:05.000Z'`.
  (new backend/tests/unit/housing/housing.repository.test.ts)
- [ ] AC2: A row with `owner_id`, `deposit`, `available_from` and `published_at` all `null` maps to
  `owner: null, deposit: null, available_from: null, published_at: null`. (same file)
- [ ] AC3: `get(id)` and `listByIds([id])` return the same new fields as `list()`. Each housing SELECT the fake
  captures contains `LEFT JOIN users u ON u.id = h.owner_id`, `to_char(h.available_from, 'YYYY-MM-DD')` and
  `status = 'published'`, and matches none of `/\b(email|password_hash|phone|avatar_key|role)\b/`. (same file)
- [ ] AC4: `summarize(option with status 'published', 1000)` returns `status: 'published'` **and**
  `budget_status: 'within'`. Job 003's `'status' in result === false` assertions are replaced by this check.
  (backend/tests/unit/housing/housing.model.test.ts)
- [ ] AC5: In the generated `openApiDocument`:
  - `components.schemas.PublicUser.properties` has exactly the keys `id, name, avatar_url, listing_count`.
  - `HousingSummary.properties.status.enum` is `['draft','published','rented','archived']`.
  - `budget_status.enum` is still `['no_budget','within','over']`.
  - `JSON.stringify(properties.owner)` contains `#/components/schemas/PublicUser` and `"nullable":true`.
  - `deposit`, `available_from` and `published_at` have `nullable: true`.
  - `HousingSummary.required` includes `owner, status, deposit, available_from, published_at, created_at, updated_at`.

  (backend/tests/unit/openapi/openapi.test.ts)
- [ ] AC6: Frontend `readOptions({ options: [opt] })`, where `opt` is a valid option plus `status: 'published'`,
  `owner: { id, name, avatar_url: null, listing_count: 1 }`, `deposit: 650`, `available_from: '2027-01-01'`,
  `published_at`, `created_at` and `updated_at`, returns `[opt]` unchanged (`toEqual`). (frontend/src/lib/housing.test.ts)
- [ ] AC7: Each of these commands, run from the repo root, prints nothing:
  - `rg -n "\bu\.(email|password_hash|phone|avatar_key|role)\b" backend/src/modules/housing`
  - `git diff main...HEAD -- backend/src/modules/housing/housing.repository.ts | rg "^[+-].*\b(INSERT|UPDATE|DELETE)\b"`
  - `git diff --name-only main...HEAD | rg "^backend/(src/server\.ts|src/config\.ts|src/modules/auth/|src/middleware/authenticate\.ts|migrations/)"`
- [ ] AC8: Backend `npm run build` and `npx vitest run` pass. Frontend `npm run lint`, `npm run test:run` and
  `npm run build` pass.

## Risks
- **Deploy order (blocking).** After this merges, every housing read selects `h.owner_id`, `h.status`, `h.deposit`,
  `h.available_from` and `h.published_at`. That covers housing list/get, POST/PUT responses, favorites, collection
  items and `/api/distance?housing_id=`. If the live DB does not have job 001's
  `0003_user_roles_listing_lifecycle.sql` applied, all of them fail with 500 "column … does not exist". The VM deploys
  itself from the repo on a systemd timer (.gitlab-ci.yml:6-7), so **a human must apply 0003 to the live DB (after a
  dry run on a copy) before this job is merged**. The approver escalates. Agents never run SQL.
- Redis caches `housing:list` and `housing:<id>` for 5 min (housing.service.ts:8). Just after deploy, cached entries
  without the new keys can be served for up to 5 minutes. The new fields can also lag owner renames or publishes by
  5 minutes. Accepted.
- v1 POST creates rows that default to `status: 'draft'` and `owner: null` once 0003 is applied, and responses will
  now show that. Nothing hides drafts yet. P1-5 sets owner and status on create.
- `owner.name` is now public on every listing. This is intended by §4 (`PublicUser`). Email, phone and role are not selected (AC3, AC7).
- The correlated count runs once per returned row. The list is unpaginated today, but `housing_options_owner_id_idx`
  (job 001) keeps each count an index lookup.
- openapi.ts may also be edited by job 004 (`UserSchema`). `PublicUser` goes directly above `HousingSummarySchema` to
  keep the hunks apart.

## Test plan
Backend (inside `backend/`, after `npm ci`):
- New `tests/unit/housing/housing.repository.test.ts` (AC1–AC3). It uses a fake postgres.js `sql`: a tagged-template
  function that records `strings.join('?')`, returns `[]` for queries over `housing_images` or `amenities` and the
  given rows otherwise, and has `array: (v) => v`.
- `tests/unit/housing/housing.model.test.ts` (AC4).
- `tests/unit/openapi/openapi.test.ts` (AC5).
- `npm run build` and `npx vitest run`.

Frontend (inside `frontend/`, after `npm ci`):
- `src/lib/housing.test.ts` (AC6).
- `npm run lint`, `npm run test:run`, `npm run build`.

Repo root: the three AC7 commands.

Skills: superpowers:brainstorming ✅ · superpowers:writing-plans ✅
