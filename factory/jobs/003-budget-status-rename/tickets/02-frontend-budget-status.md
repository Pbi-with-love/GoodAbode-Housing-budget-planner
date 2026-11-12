# 02: Frontend reads `budget_status`
**Blocked by:** none (same branch as 01; the frontend tests use fixtures, not the live API)
**ACs:** AC4, AC5, AC6 (frontend part), AC8 (frontend part)
**Files:**
- create `frontend/src/lib/housing.test.ts`
- modify `frontend/src/lib/housing.ts:2,59,119-122`
- modify `frontend/src/lib/affordability.ts:4,7`
- modify `frontend/src/pages/HomePage.tsx:121`
- modify `frontend/src/components/HomeHousingCard.tsx:42,45,66,70`
- modify `frontend/src/components/HousingAffordability.tsx:6`
- modify `frontend/src/components/SavedHousingCard.tsx:70`
- modify fixtures: `frontend/src/services/favoritesService.test.ts:61`, `frontend/src/pages/HousingPage.test.tsx:75`,
  `frontend/src/pages/HomePage.test.tsx:85`, `frontend/src/pages/AccountPage.test.tsx:126`,
  `frontend/src/pages/ExplorePage.test.tsx:50,214`, `frontend/src/components/CardPaginator.test.tsx:38`,
  `frontend/src/components/HomeHousingCard.test.tsx:37,81,92,128,140`,
  `frontend/src/components/HousingAffordability.test.tsx:7,11,12`
**Done when:**
- [ ] `HousingOption` has `budget_status`, no `status`; `isHousingOption` requires `budget_status`
- [ ] every reader listed above uses `budget_status`
- [ ] `npm run lint`, `npm run test:run`, `npm run build` pass inside `frontend/`
- [ ] AC6 `rg` restricted to `frontend/src` prints nothing
- [ ] untouched: `BudgetStatus` component and its test, `BudgetStatus`/`FormStatus` types, HousingList/HousingForm/
  LocationForm/FavoritesContext/ExplorePage `budgetState`/Login/Register `status`, `role="status"`, CSS files

**Goal:** match the backend wire field from ticket 01 (API-PLAN-02 §5).

**Interfaces:**
- Consumes: wire field `budget_status: 'no_budget' | 'within' | 'over'` on every option in `{ options: [...] }`
  (ticket 01).
- Produces: `HousingOption.budget_status: BudgetStatus` in `frontend/src/lib/housing.ts` (replaces `status`).
  `BudgetStatus` component keeps prop `status`; callers pass `status={option.budget_status}`.

Run `npm ci` in `frontend/` first if `node_modules` is missing.

- [ ] **Step 1: Write the failing parser test**

Create `frontend/src/lib/housing.test.ts` (import `describe, expect, it` from "vitest", like the other tests):
- a full valid option fixture: id, location {id,address,city,postal_code,country,latitude,longitude}, name, rent,
  utilities, internet, bedrooms, bathrooms, size_m2, `housing_type: "studio"`, `description: null`, `images: []`,
  `amenities: []`, `total`, `budget_status: "within"`, `remaining`.
- `it("accepts an option with budget_status")`: `expect(readOptions({ options: [option] })).toEqual([option])`.
- `it("rejects the legacy status field")`: build `{ ...option, status: "within" }` minus `budget_status`;
  `expect(() => readOptions({ options: [legacy] })).toThrow("The server returned an invalid housing option.")`.

- [ ] **Step 2: Rename fixtures and run to see failures**

In every fixture file listed above, rename the key `status:` → `budget_status:` on housing-option objects (values
unchanged). In HousingAffordability.test.tsx the objects are `as HousingOption` casts, so tsc will not flag a miss:
change all three. Leave test descriptions as they are.

Run (in `frontend/`): `npm run test:run`
Expected: FAIL (parser rejects `budget_status` fixtures; badges and affordability labels missing).

- [ ] **Step 3: Implement**

- housing.ts: type field `status: BudgetStatus` → `budget_status: BudgetStatus`; `isHousingOption` checks
  `value.budget_status` against the same three values; header comment line 2 "totals and status" → "totals and
  budget status".
- affordability.ts:4,7, HomeHousingCard.tsx:42,45,66,70, HousingAffordability.tsx:6 (class names unchanged),
  SavedHousingCard.tsx:70: `option.status` → `option.budget_status`.
- HomePage.tsx:121: `status: "within" as const` → `budget_status: "within" as const`.

- [ ] **Step 4: Verify**

Run (in `frontend/`): `npm run lint && npm run test:run && npm run build`
Expected: all three exit 0.

Run (repo root):
`rg -n "status: ['\"](no_budget|within|over)['\"]|\.status === ['\"](no_budget|within|over)['\"]|\.status\)\.toBe\(['\"](no_budget|within|over)|status: z\.enum\(\['no_budget'|option\.status|value\.status" frontend/src`
Expected: no output.

- [ ] **Step 5: Commit**

```bash
git add frontend/src
git commit -m "refactor: read budget_status from housing options in the frontend"
```
