# Grill — 005-listing-response-shape (P2-2)

CodeGraph: used (indexes the integrate_backend checkout). No Bash tool, so `git show main:<path>` was not available.
For main I used jobs 001/002/003 spec.md + build.md, which describe exactly what they changed.

## Settled
1. Which fields are added? → `owner` (PublicUser | null), `status` (draft | published | rented | archived),
   `deposit` (number | null), `available_from` (YYYY-MM-DD | null), `published_at` (string | null), `created_at`,
   `updated_at`. → API-PLAN-02 §5 `ListingSchema`, backlog P2-2.
2. Where do they come from? → `housing_options.owner_id/status/available_from/deposit/published_at` are added by job 001's
   `0003_user_roles_listing_lifecycle.sql`. `created_at/updated_at` already exist. → job 001 spec, docs/database/schema.md:60-74.
3. Can owner be null? → Yes. `owner_id` is nullable with `ON DELETE SET NULL`, and every existing row has no owner.
   → §5 `owner: PublicUserSchema.nullable()`, job 001 spec.
4. PublicUser fields? → exactly `id, name, avatar_url, listing_count`. No email, phone, role, avatar_key.
   → §4 `PublicUserSchema` ("no email/phone").
5. What does `listing_count` count? → The owner's **published** listings. §4 says `GET /api/users/{id}/listings` returns
   "that user's published listings", and §1 forbids leaking non-published listings. The count must match that list.
6. `available_from` format? → `YYYY-MM-DD` string. → §5 comment `// YYYY-MM-DD`. postgres.js parses `date` into a JS
   `Date` (UTC midnight → `"2027-01-01T00:00:00.000Z"`), so the SELECT must return text (`to_char(…, 'YYYY-MM-DD')`).
7. Does lifecycle `status` collide with budget status? → No. Job 003 renamed budget `status` to `budget_status` on main.
   `summarize()` spreads the option (with `status`) and then adds `budget_status`. → job 003 spec/build.
8. Does the frontend parser break on the new keys? → No. `isHousingOption` (frontend/src/lib/housing.ts:114-143) checks
   only the keys it knows, and on main it checks `budget_status` instead of `status`. `readOptions` returns the objects
   unchanged, so extra keys pass through. A lifecycle `status: 'published'` is ignored by the budget check.
9. Does the backend reject the new keys when the frontend sends an option back on PUT? → No. `housingBodySchema`
   (housing.schema.ts:163) is a plain `z.object`, which strips unknown keys.
10. Scope? → Response shape only, on the existing reads: `fetchOptions` (two SELECTs) and `listByIds` in
    housing.repository.ts. These feed GET/POST/PUT `/api/housing-option`, favorites, collection items and
    `/api/distance?housing_id=`. No write-path, visibility or route changes. → orchestrator brief, backlog P2-3/P1-5.
11. Files off limits? → auth.service.ts, auth.repository.ts, middleware/authenticate.ts, server.ts, config.ts (job 004).
    → orchestrator brief.

## Assumed
1. **`avatar_url` is always `null` in this job.** No code writes `avatar_key` yet (avatar upload is phase 4, §8), so
   every value is NULL. There is no `MEDIA_BASE_URL` to build a URL from, and config.ts belongs to job 004. The SELECT
   does not read `avatar_key`. Code comment: `shortcut: avatar_url is null until the phase-4 media pipeline adds MEDIA_BASE_URL`.
2. **Timestamps pass through like collections.repository.ts:16.** postgres.js returns `Date`. `res.json` and the Redis
   cache's `JSON.stringify` turn it into ISO 8601 (`2026-01-02T03:04:05.000Z`). The model types them as `string`, as
   `Collection.created_at` does.
3. **`deposit`** is a `numeric` that comes back as a string → `pf()`. NULL stays `null`.
4. **The owner is loaded in the same SELECT**, with `LEFT JOIN users u ON u.id = h.owner_id` and a correlated
   `COUNT(*)` subquery on `housing_options` filtered by `owner_id` and `status = 'published'`. job 001 adds the
   `housing_options_owner_id_idx` index. No extra round trip and no new repository method.
5. **No `owner_id` field on `HousingOption`.** `owner.id` carries the same value. P2-3 can add an internal field
   for `requireListingOwner` if it needs one.
6. **Frontend: no type or code change**, only one parser test proving that the new keys (including lifecycle `status`)
   are accepted. Nothing in the UI shows them yet, so adding them to the `HousingOption` type is YAGNI until a page reads them.
7. **Existing tests.** Job 003's `'status' in result === false` assertions (housing.model.test.ts) and
   `'status' in schema.properties === false` (tests/unit/openapi/openapi.test.ts) become wrong by design. They are
   replaced with positive checks on the lifecycle `status`. Other fixtures (controller, favorites, collections) are left
   alone: vitest does not type-check, and tsconfig excludes `tests/`.
8. **README.md:151-158** gets one sentence listing the new fields. Historical docs are not edited.
9. **The OpenAPI `PublicUser`** is registered as its own component, placed directly before `HousingSummarySchema`,
   away from `UserSchema`, which job 004 may edit.

## Alternatives considered
- Build `avatar_url` from `avatar_key` + a new `MEDIA_BASE_URL` env var: needs config.ts (job 004's file) for a column
  that is always NULL. Rejected.
- Count all of the owner's listings in `listing_count`: would leak how many drafts and archived listings there are (§1).
  Rejected.
- Load owners in a separate batched query (like `loadImagesFor`): one more round trip and a third map, no gain over a
  LEFT JOIN. Rejected.
- Shared SQL fragment for the three duplicated SELECT column lists: a refactor outside the shape change, and it makes
  the fake-`sql` test harder. Rejected; the three lists are edited identically.
- Tolerate a DB without 0003 (e.g. `to_jsonb(h)->>'status'`): hides a deploy-order bug behind hacky SQL. Rejected; it
  is stated as a deploy precondition in Risks instead.
- Return `available_from` as a `Date`/ISO timestamp: violates §5 `YYYY-MM-DD`. Rejected.
- Add the new fields to the frontend `HousingOption` type now: no reader. Rejected (P2 UI jobs add them).

## Open
None. Nothing changes the acceptance criteria. The deploy-order hazard is a Risk for the approver to escalate, not a
decision.
