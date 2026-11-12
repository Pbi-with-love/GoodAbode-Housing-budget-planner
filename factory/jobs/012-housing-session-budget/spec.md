# Housing budget enrichment from the session user (P1-4)

## Problem
`GET/POST/PUT /api/housing-option` compute `budget_status` for whatever `?user_id=` the caller sends
(`housing.controller.ts` `enrichOptions`: `optionalUuidQuery(req.query.user_id, …)`). Anyone can read anyone's budget
status. The frontend sends `?user_id=` from `ExplorePage` via `listHousingOptions(userId)`.

## Proposed behaviour
API-PLAN-02 §1 (user only from the session token, remove every `user_id` param), §2 row "`?user_id=` on housing
endpoints", §3 item 2 (no token → anonymous, invalid token → 401 `session_invalid`).

Backend (housing module, its route wiring, openapi):
- `enrichOptions` takes the budget user from `req.user?.id` only. No user → `summarize(o, undefined)` →
  `budget_status: 'no_budget'`, no `remaining`/`over_by`. `req.query.user_id` is no longer read; sending it has no
  effect and never 400s.
- `createHousingRouter(controller, authenticate, optionalAuth)`: `GET /api/housing-option` runs `optionalAuth` first.
  POST/PUT/DELETE unchanged (`authenticate`), so their responses use the writer's own budget.
- `app.ts`: `const optionalAuth = createOptionalAuthMiddleware(authService);` passed to `createHousingRouter`.
- `openapi.ts`: remove the `user_id` query param from GET, POST and PUT `/api/housing-option` (POST/PUT lose their
  `query` object). GET gets `security: [{ [bearerAuth.name]: [] }, {}]` and a `401` response (`ErrorSchema`,
  "Session token invalid or expired").

Frontend:
- `listHousingOptions(session?: AuthSession | null)` in `frontend/src/services/housingService.ts`: with a session →
  `authenticatedFetch(session, HOUSING_API)`; without → `fetch(HOUSING_API)`. Never adds `user_id`. Remove the stale
  comment on line 64.
- `ExplorePage` passes `session` (not `session?.user.id`) in both calls; effect deps `[session]`. HomePage and
  HousingPage unchanged.

Builder note: this checkout is stale. On main, `summarize()` already returns `budget_status` (job 003) and
`authenticate.ts` exports `createOptionalAuthMiddleware` and `requireRole` (job 009). Read the worktree files first and
read `req.user` the way main's other controllers do (e.g. favorites).

## Out of scope
- `/api/listings`, `Deprecation` headers, pagination (§5, §2 later rows).
- `GET /api/distance` visibility check; `security` on POST/PUT/DELETE in openapi (P1-5).
- Anything under `backend/src/modules/amenities/` (job 011), `backend/src/middleware/`, `backend/src/modules/auth/`,
  `backend/migrations/`.
- Frontend handling of 401 (auto-logout, retry anonymously). HomePage/HousingPage budget display.
- Session Redis cache (does not affect this: budget amount is read per request).

## Acceptance criteria
- [ ] AC1: Controller unit test: `getHousingOption` with `req.user = { id: U, … }` and `amountFor` resolving `1000`
  calls `budgetService.amountFor(U)` once and returns `budget_status: 'within'` with `remaining` for an option whose
  total is 930; with `amountFor` resolving `900` → `budget_status: 'over'`, `over_by: 30`.
- [ ] AC2: Controller unit test: no `req.user` and `query: { user_id: '<valid uuid>' }` → `amountFor` not called, every
  option has `budget_status: 'no_budget'` and no `remaining`/`over_by` keys.
- [ ] AC3: Controller unit test: no `req.user`, `query: { user_id: 'not-a-uuid' }` → 200 with `no_budget` (no 400).
- [ ] AC4: Controller unit test: `createHousingOption` and `updateHousingOption` with `req.user.id = U` call
  `amountFor(U)`.
- [ ] AC5: Routes test (supertest, real `createHousingRouter`, real `createOptionalAuthMiddleware` with a stubbed
  `authService.authenticate`, real `errorHandler`): `GET /api/housing-option` with no header → 200 and
  `authenticate` not called; `Authorization: Bearer bad` (stub rejects with `AppError.unauthorized(…, 'session_invalid')`)
  → 401 `{ code: 'session_invalid' }`; `Bearer good` → 200 and `amountFor` called with the stub user's id;
  `?user_id=<other uuid>` with no header → `amountFor` not called.
- [ ] AC6: OpenAPI test: `openApiDocument.paths['/api/housing-option']` get/post/put have no parameter named
  `user_id`; get has `security` deep-equal `[{ bearer_auth: [] }, {}]` and a `401` response.
- [ ] AC7: From repo root, `rg -n "user_id" backend/src/modules/housing frontend/src/services/housingService.ts`
  prints nothing and `rg -n "budget enrichment" backend/src/openapi.ts` prints nothing.
- [ ] AC8: `housingService.test.ts`: `listHousingOptions(session)` calls `fetch` with `/api/housing-option` and an
  `Authorization: Bearer <access_token>` header, URL without `user_id`; `listHousingOptions()` calls
  `fetch('/api/housing-option')` with no `Authorization` header.
- [ ] AC9: `ExplorePage.test.tsx`: signed in → `listHousingOptions` called with the session object; signed out →
  called with `null`.
- [ ] AC10: `git diff --name-only main...HEAD` lists nothing under `backend/src/modules/amenities/`,
  `backend/src/middleware/`, `backend/src/modules/auth/`, `backend/migrations/`.
- [ ] AC11: `backend/`: `npm run build`, `npx vitest run` pass. `frontend/`: `npm run lint`, `npm run test:run`,
  `npm run build` pass.

## Risks
- Breaking for API clients that relied on `?user_id`: they now get `no_budget` silently. Intended (§2).
- A stale stored session on Explore now fails the whole list with 401 "Session was not found or has expired." instead
  of loading without badges. Same page's budget fetch already fails that way; user re-logs in.
- `app.ts` and `openapi.ts` are also edited by job 011 (different lines: amenities router line, Amenity section).
  Expect a trivial merge.

## Test plan
- Change `backend/tests/unit/housing/housing.controller.test.ts`: AC1–AC4 (stub `req` gets `user`; existing tests keep
  `{ query: {} }`).
- Add `backend/tests/unit/housing/housing.routes.test.ts`: AC5 (small express app: `express.json()`, router, `errorHandler`).
- Extend `backend/tests/unit/openapi/openapi.test.ts` (main path from job 003): AC6.
- Change `frontend/src/services/housingService.test.ts` (AC8) and `frontend/src/pages/ExplorePage.test.tsx` lines ~220
  and ~295 (AC9).
- Commands: `npm ci` in each touched package (fresh worktree). Inside `backend/`: `npm run build`, `npx vitest run`.
  Inside `frontend/`: `npm run lint`, `npm run test:run`, `npm run build`. Repo root: AC7 and AC10 commands.

Skills: superpowers:brainstorming ✅ · superpowers:writing-plans ✅ · ponytail:ponytail ✅ (hook-loaded, not Skill tool)
