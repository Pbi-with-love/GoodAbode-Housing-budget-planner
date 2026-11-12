# Rename budget `status` to `budget_status` in housing summaries

## Problem
`summarize()` (backend/src/modules/housing/housing.model.ts:73-98) spreads the housing option and then sets the budget
`status`. API-PLAN-02 §5 adds a listing lifecycle `status` (`draft | published | rented | archived`) on the same object,
so the two would overwrite each other. §5 settles it: "v1 `status` (budget) is renamed `budget_status`".

## Proposed behaviour
Every housing summary the API returns (`GET/POST/PUT /api/housing-option`, favorites list, collection items) carries
`budget_status: 'no_budget' | 'within' | 'over'` instead of `status`. Values, `remaining`, `over_by`, `total`,
`cost_per_m2` and `commute` are unchanged. No `status` key is emitted any more. (§5 `ListingSchema.budget_status`.)

- Backend: `HousingSummary.status` → `budget_status`; `summarize()` writes `budget_status`. Favorites, collections
  and the housing controller call `summarize()` and need no edit.
- OpenAPI: `HousingSummarySchema` (backend/src/openapi.ts:124) field renamed. Nothing else in openapi.ts changes.
- Frontend: `HousingOption.status` → `budget_status` in src/lib/housing.ts; `isHousingOption` validates
  `budget_status`; every reader of a housing option's budget status switches to `budget_status` (affordability.ts,
  HomePage.tsx, HomeHousingCard.tsx, HousingAffordability.tsx, SavedHousingCard.tsx). The `BudgetStatus` component
  keeps its `status` prop.
- README.md:156-158 says `budget_status`.
- Users see no change: same badges, same texts, same CSS classes.

## Out of scope
- The listing lifecycle `status`, `/api/listings`, and every other §5 change.
- Anything in backend/src/shared/errors.ts, backend/src/middleware/error-handler.ts, the `Error` schema in openapi.ts,
  any `AppError(...)` call (job 002), and backend/migrations/*.sql (job 001).
- Non-budget `status` fields: FormStatus props, HousingList fetch state, FavoritesContext `status`, ExplorePage
  `budgetState.status`, Login/Register `status`, `role="status"`, HTTP `status`/`statusCode`, `HealthSchema.status`.
- Renaming the `BudgetStatus` type or the `BudgetStatus` component prop.
- A backward-compatible `status` alias.
- Historical docs (docs/ARCHITECTURE.md, docs/TEST_PLAN.md, docs/SPEC_HOME_PAGE_REDESIGN.md, frontend/docs/**).

## Acceptance criteria
- [ ] AC1: `summarize(option)` returns `budget_status: 'no_budget'`; with budget 1000 and total 930 → `'within'`,
  `remaining: 70`; with budget 900 → `'over'`, `over_by: 30`; with budget 930 → `'over'`, `over_by: 0`. In every case
  `'status' in result` is `false`. (backend/tests/unit/housing/housing.model.test.ts)
- [ ] AC2: `FavoritesService.list()` returns items with `budget_status: 'no_budget'` when the user has no budget.
  (backend/tests/unit/favorites/favorites.service.test.ts)
- [ ] AC3: In the generated `openApiDocument`, `components.schemas.HousingSummary.properties` has `budget_status`
  with enum `['no_budget', 'within', 'over']` and has no `status` key. (new backend/tests/unit/openapi/openapi.test.ts)
- [ ] AC4: Frontend `readOptions({ options: [<option with budget_status: 'within'>] })` returns that option; the same
  option carrying `status: 'within'` and no `budget_status` makes `readOptions` throw
  "The server returned an invalid housing option.". (new frontend/src/lib/housing.test.ts)
- [ ] AC5: Frontend components render budget status from `budget_status`: HomeHousingCard shows "Within budget" /
  "Over budget" badges and the green/red BudgetStatus text from `budget_status`; `affordabilityLabel` returns
  "Exactly matches your housing budget" for `{ budget_status: 'over', over_by: 0 }`. All existing frontend test
  fixtures use `budget_status`. (HomeHousingCard.test.tsx, HousingAffordability.test.tsx and the fixtures in Test plan)
- [ ] AC6: This command prints nothing (run from repo root):
  `rg -n "status: ['\"](no_budget|within|over)['\"]|\.status === ['\"](no_budget|within|over)['\"]|\.status\)\.toBe\(['\"](no_budget|within|over)|status: z\.enum\(\['no_budget'|option\.status|value\.status" backend/src backend/tests frontend/src`
- [ ] AC7: The diff does not touch backend/src/shared/errors.ts, backend/src/middleware/error-handler.ts,
  backend/migrations/, the `ErrorSchema` block of openapi.ts, or any `AppError` call:
  `git diff --name-only main...HEAD` lists none of the first three, and `git diff main...HEAD -- backend/src/openapi.ts`
  changes only the `HousingSummarySchema` line.
- [ ] AC8: Backend `npm run build` and `npx vitest run`; frontend `npm run lint`, `npm run test:run`, `npm run build`
  all pass.

## Risks
- Breaking wire change: any client other than this frontend that reads `status` breaks. None is known; the VM deploys
  backend and frontend from one checkout (.gitlab-ci.yml:6-7).
- `{ status: ... } as HousingOption` casts (HousingAffordability.test.tsx) compile even with the wrong key, so a missed
  fixture can pass silently. AC6 catches the pattern.
- openapi.ts is also edited by job 002 (error schema). Keep the edit to line 124 so the merge is trivial.

## Test plan
Backend (inside `backend/`, after `npm ci` in a fresh worktree):
- Change tests/unit/housing/housing.model.test.ts:62-99 to assert `result.budget_status` and `'status' in result === false`.
- Change tests/unit/favorites/favorites.service.test.ts:83 to `result[0]!.budget_status`.
- Add tests/unit/openapi/openapi.test.ts (AC3).
- Run `npm run build` and `npx vitest run`.

Frontend (inside `frontend/`, after `npm ci`):
- Add src/lib/housing.test.ts (AC4).
- Rename the key in fixtures: src/services/favoritesService.test.ts:61, src/pages/HousingPage.test.tsx:75,
  src/pages/HomePage.test.tsx:85, src/pages/AccountPage.test.tsx:126, src/pages/ExplorePage.test.tsx:50,214,
  src/components/CardPaginator.test.tsx:38, src/components/HomeHousingCard.test.tsx:37,81,92,128,140,
  src/components/HousingAffordability.test.tsx:7,11,12.
- Run `npm run lint`, `npm run test:run`, `npm run build`.

Repo root: the AC6 `rg` command and the AC7 `git diff` checks.

Skills: superpowers:brainstorming ✅ · superpowers:writing-plans ✅
