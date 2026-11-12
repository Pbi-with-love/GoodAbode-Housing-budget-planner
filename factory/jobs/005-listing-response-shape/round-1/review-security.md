VERDICT: PASS

## Required
None.

## Optional
1. Pre-existing, for P2-3: `backend/src/modules/housing/housing.controller.ts:52-58` (`GET /api/housing-option`, list and `?id=`) and `backend/src/modules/destination/destination.controller.ts:29` (`/api/distance?housing_id=`) still return non-published listings to anonymous callers. Once 0003 is applied, v1 POST creates `status: 'draft'` rows, and this change now labels them `status: 'draft'` and attaches `owner`. So an anonymous caller can see that user X has a draft. The spec puts visibility out of scope, so this is not a blocker. P2-3 must filter by status/owner and return 404 for someone else's non-published listing. It must also stop caching one shared `housing:list` / `housing:<id>` entry (`housing.service.ts:7-8`) for every viewer.
2. Accepted in the spec: `owner.name` and `listing_count` are cached for 5 min in `housing:list` and `housing:<id>`. Case: a user is deleted (`owner_id` ON DELETE SET NULL) or renamed. Their name keeps being served for up to 5 min. That is a minor privacy lag, not a leak of a private field.
3. Pre-existing §1 violation: `housing.controller.ts:24` still reads `?user_id=` from the query (`optionalUuidQuery(req.query.user_id)`). Anyone can see whether another user's budget is within or over (`budget_status`) and by how much (`remaining`/`over_by`). This change does not touch it.
4. The tests use a fake `sql` (`backend/tests/unit/housing/housing.repository.test.ts`) and only check the SQL text, so the `status = 'published'` filter has never run against Postgres. The filter is correct as written (`housing.repository.ts:173-174`, with matching copies in the other two SELECTs).

## What I checked
- No private user field can reach a response. All three SELECTs (`housing.repository.ts:~170-177`, `~189-196`, `~234-241`) read only `u.name` from `users`. `toHousingOption` (`housing.repository.ts:79-89`) builds `owner` field by field: `id`, `name`, `avatar_url: null`, `listing_count`. It does not spread the row, and `HousingRow` has no email, phone, role, password_hash or avatar_key. `summarize()` spreads the mapped option, not the raw row. The OpenAPI `PublicUser` has exactly those four keys.
- `listing_count` uses a correlated `COUNT(*)` filtered by `o.owner_id = h.owner_id AND o.status = 'published'`, so drafts, rented and archived listings are not counted (§1/§4). A NULL `owner_id` yields `owner: null`, and the count is ignored.
- SQL: only postgres.js tagged templates (`${id}`, `this.sql.array(ids)`). There is no string concatenation, and no new user input reaches SQL.
- Auth and sessions: no change to auth, middleware, sessions or the Redis session cache. No `req.user` handling changed. No write path changed.
- No new dependencies, no `.env` or secrets in the diff, no frontend source change (test only), no `dangerouslySetInnerHTML`. Error handling is unchanged.

CodeGraph: not used. The index is of an older checkout, so I read the changed files and callers from the worktree with grep/sed.

Skills: none (independent review)
