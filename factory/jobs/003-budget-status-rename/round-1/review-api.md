VERDICT: PASS

The rename is complete and matches API-PLAN-02 §5 (`budget_status`). `summarize()` and `HousingSummary` emit only `budget_status`. Favorites and collections reuse `summarize()`. `HousingSummarySchema` in `backend/src/openapi.ts:124` is renamed with the same enum. `remaining`, `over_by`, `total`, `cost_per_m2` and `commute` are unchanged. No endpoint, error shape or status code changed.

Every frontend reader of the old field moved in this job. I checked `frontend/src` for `.status`:
- `frontend/src/lib/housing.ts` (type and `isHousingOption`)
- `frontend/src/lib/affordability.ts`
- `frontend/src/components/HomeHousingCard.tsx`, `HousingAffordability.tsx` and `SavedHousingCard.tsx`
- `frontend/src/pages/HomePage.tsx:121`

The remaining `status` hits are unrelated: form and list state, `role="status"`, and the `BudgetStatus` prop that the spec keeps. No `status` alias is left, which matches the spec. The `README.md` text is updated.

## Required
None.

## Optional
1. The AC6 `rg` command does not print nothing. The patterns `status: ['"]within['"]` and `status: z\.enum\(\['no_budget'` also match inside `budget_status: ...`. I ran it and got 19 hits, all of them correct `budget_status` lines. Anchor the patterns with `\bstatus` preceded by a non-underscore, for example `(?<![_a-z])status:`, using `rg -P`. This is a defect in the spec's check, not in the code.

Skills: none (independent review)
