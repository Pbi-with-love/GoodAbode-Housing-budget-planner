# Grill: 003 budget-status-rename

CodeGraph: used (summarize, HousingSummary, openapi.ts, frontend lib/housing.ts, affordability.ts, HomePage.tsx). Grep used for an exhaustive `status` sweep of backend/ and frontend/src.

## Settled

1. New field name? → `budget_status`, values unchanged (`no_budget | within | over`). → API-PLAN-02 §5 ("v1 `status` (budget) is renamed `budget_status`"), `ListingSchema.budget_status`.
2. Keep `status` as a deprecated alias for a while? → No. The point is to free `status` for the listing lifecycle (§5 `status: draft|published|rented|archived`); an alias would collide the same way. The frontend is the only client and lives in this monorepo. → §5; repo.md "Working on docs/API-PLAN-02.md" bullet 1.
3. Which backend producers? → Only `summarize()` (backend/src/modules/housing/housing.model.ts:63-98). Favorites (favorites.service.ts `enrich`), collections (collections.service.ts `listItems`) and housing.controller.ts `enrichOptions` call `summarize` but never read `.status`; they need no edit. → CodeGraph blast radius of `summarize`; grep of backend/src.
4. Which backend tests read it? → tests/unit/housing/housing.model.test.ts:66,76,86,96 and tests/unit/favorites/favorites.service.test.ts:83. No integration test or openapi test reads it. → grep backend/tests.
5. openapi.ts scope? → Only `HousingSummarySchema` line 124. `HealthSchema.status` (line 217) is HTTP health, not budget; untouched. Error schema untouched (job 002). → backend/src/openapi.ts.
6. Frontend readers of a housing option's budget status? → src/lib/housing.ts:2(comment),59,119-122; src/lib/affordability.ts:4,7; src/pages/HomePage.tsx:121; src/components/HomeHousingCard.tsx:42,45,66,70; src/components/HousingAffordability.tsx:6; src/components/SavedHousingCard.tsx:70. → grep frontend/src.
7. Frontend test fixtures? → src/services/favoritesService.test.ts:61; src/pages/HousingPage.test.tsx:75; src/pages/HomePage.test.tsx:85; src/pages/AccountPage.test.tsx:126; src/pages/ExplorePage.test.tsx:50,214; src/components/CardPaginator.test.tsx:38; src/components/HomeHousingCard.test.tsx:37,81,92,128,140; src/components/HousingAffordability.test.tsx:7,11,12. → grep frontend/src.
8. Not budget status, must stay: FormStatus/`status` props of HousingForm and LocationForm, HousingList `status` (fetch state), FavoritesContext `status`, ExplorePage `budgetState.status`, LoginPage/RegisterPage `status`, `role="status"`, fetch `Response.status`, backend `res.status(...)`, `statusCode`, error-handler `err.status`, HealthSchema `status`, migration 0003 `status` column. → grep.
9. Deploy skew? → No CI deploy job; the VM deploys itself from one checkout (`.gitlab-ci.yml:6-7`), so backend and frontend ship together.

## Assumed

1. The `BudgetStatus` React component keeps its prop name `status` (it is a component API, not the wire field). Only callers change: `status={option.budget_status}`. BudgetStatus.tsx and BudgetStatus.test.tsx are not edited.
2. The CSS modifier in HousingAffordability.tsx keeps its class names (`housing-affordability--within` etc.); only the expression changes to `option.budget_status`. No CSS edit.
3. The local variable in `summarize()` becomes `budgetStatus`; the return object writes `budget_status: budgetStatus`.
4. README.md:156-158 (current API docs) is updated to say `budget_status`. Historical design docs (docs/ARCHITECTURE.md, docs/TEST_PLAN.md, docs/SPEC_HOME_PAGE_REDESIGN.md, frontend/docs/superpowers/plans/*) are not edited.
5. Add one small backend test that the generated OpenAPI `HousingSummary` has `budget_status` and no `status` property, because nothing currently checks openapi.ts. New file, so no conflict with job 002.
6. Test descriptions such as "renders Within budget badge when status is within" may keep their wording.

## Alternatives considered

- Send both `status` and `budget_status` during a transition: blocks the lifecycle `status` it is meant to free; one client, one deploy. Rejected.
- Nest budget data (`budget: { status, remaining, over_by }`): contradicts §5 `ListingSchema`, bigger change. Rejected.
- Rename the `BudgetStatus` component prop to `budgetStatus` too: no collision there, churn only. Rejected.
- Rename the frontend `BudgetStatus` type: no collision, churn only. Rejected.

## Open

None.
