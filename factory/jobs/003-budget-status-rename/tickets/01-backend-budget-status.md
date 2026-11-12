# 01: Backend and OpenAPI emit `budget_status`
**Blocked by:** none
**ACs:** AC1, AC2, AC3, AC6 (backend part), AC7, AC8 (backend part)
**Files:**
- modify `backend/src/modules/housing/housing.model.ts:63-98`
- modify `backend/src/openapi.ts:124` (this line only)
- modify `backend/tests/unit/housing/housing.model.test.ts:62-99`
- modify `backend/tests/unit/favorites/favorites.service.test.ts:83`
- create `backend/tests/unit/openapi/openapi.test.ts`
- modify `README.md:156-158`
**Done when:**
- [ ] `summarize()` returns `budget_status`, never `status`
- [ ] OpenAPI `HousingSummary` has `budget_status`, no `status`
- [ ] `npm run build` and `npx vitest run` pass inside `backend/`
- [ ] AC6 `rg` restricted to `backend/src backend/tests` prints nothing
- [ ] errors.ts, error-handler.ts, migrations, `ErrorSchema`, `HealthSchema` and every `AppError` call untouched

**Goal:** free the `status` key on housing summaries for the §5 listing lifecycle (API-PLAN-02 §5).

**Interfaces:**
- Consumes: `BudgetStatus` from `backend/src/modules/budget/budget.model.ts` (unchanged).
- Produces: `HousingSummary.budget_status: BudgetStatus` (replaces `status`). Wire field `budget_status` on every
  housing summary; ticket 02 reads it. Favorites, collections and housing.controller.ts call `summarize()` and need
  no edit.

Run `npm ci` in `backend/` first if `node_modules` is missing.

- [ ] **Step 1: Update the failing tests**

housing.model.test.ts, the four budget cases (lines 62-99): replace `result.status` with `result.budget_status`
(same expected values: `'no_budget'`, `'within'`, `'over'`, `'over'`) and add to each case:
```ts
expect('status' in result).toBe(false);
```
favorites.service.test.ts:83 → `expect(result[0]!.budget_status).toBe('no_budget');`

Create `backend/tests/unit/openapi/openapi.test.ts` (vitest globals, same import style as other tests):
```ts
import { openApiDocument } from '../../../src/openapi.js';

describe('openApiDocument HousingSummary', () => {
  it('exposes budget_status and no status', () => {
    const schema = openApiDocument.components?.schemas?.HousingSummary as {
      properties: Record<string, { enum?: string[] }>;
    };
    expect(schema.properties.budget_status?.enum).toEqual(['no_budget', 'within', 'over']);
    expect('status' in schema.properties).toBe(false);
  });
});
```

- [ ] **Step 2: Run and see them fail**

Run (in `backend/`): `npx vitest run tests/unit/housing/housing.model.test.ts tests/unit/favorites/favorites.service.test.ts tests/unit/openapi/openapi.test.ts`
Expected: FAIL (`budget_status` undefined; `'status' in ...` true).

- [ ] **Step 3: Implement**

- housing.model.ts: interface field `status: BudgetStatus` → `budget_status: BudgetStatus`; in `summarize()` rename the
  local `status` to `budgetStatus` and return `budget_status: budgetStatus` in place of `status,`. Nothing else.
- openapi.ts:124: `status: z.enum([...])` → `budget_status: z.enum(['no_budget', 'within', 'over'])`. Touch no other
  line of openapi.ts (job 002 edits the error schema in parallel).
- README.md:156: `` `status` `` → `` `budget_status` ``; line 158 "status" → "budget status".

- [ ] **Step 4: Run and see them pass**

Run (in `backend/`): `npm run build && npx vitest run`
Expected: tsc exits 0; all tests pass.

Run (repo root):
`rg -n "status: ['\"](no_budget|within|over)['\"]|\.status === ['\"](no_budget|within|over)['\"]|\.status\)\.toBe\(['\"](no_budget|within|over)|status: z\.enum\(\['no_budget'|option\.status|value\.status" backend/src backend/tests`
Expected: no output.

Run (repo root): `git diff -- backend/src/openapi.ts`
Expected: exactly one changed line, inside `HousingSummarySchema`.

- [ ] **Step 5: Commit**

```bash
git add backend/src/modules/housing/housing.model.ts backend/src/openapi.ts backend/tests/unit/housing/housing.model.test.ts backend/tests/unit/favorites/favorites.service.test.ts backend/tests/unit/openapi/openapi.test.ts README.md
git commit -m "refactor: rename housing summary budget status to budget_status"
```
