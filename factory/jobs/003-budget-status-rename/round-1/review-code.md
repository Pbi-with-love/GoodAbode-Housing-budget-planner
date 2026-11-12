VERDICT: PASS

## Commands
- backend `npm run build` → exit 0
- backend `npx vitest run` → 182 passed (21 files)
- frontend `npm run lint` → exit 0
- frontend `npm run test:run` → 126 passed (22 files)
- frontend `npm run build` → built OK
- AC6 literal rg → matches only lines that contain `budget_status` (`grep -vc budget_status` → 0). The regex has no word boundary, so it cannot print nothing as written (spec flaw, not a code flaw). With `\b` before the two `status:` alternatives it prints nothing.
- AC7 → `git diff --name-only main...HEAD` lists no errors.ts, error-handler.ts or migrations/. openapi.ts diff is exactly the one `HousingSummarySchema` line. No AppError lines touched.
- Grep of remaining frontend `status` uses: all non-budget (FormStatus, HousingList, Favorites, Login/Register, ExplorePage budgetState). No missed reader.

## Acceptance criteria
- AC1 ✅ `backend/tests/unit/housing/housing.model.test.ts` summarize cases (no_budget, within/remaining 70, over/over_by 30, exact 0, `'status' in result` false)
- AC2 ✅ `backend/tests/unit/favorites/favorites.service.test.ts` list() asserts `budget_status`
- AC3 ✅ `backend/tests/unit/openapi/openapi.test.ts` (enum and no `status`)
- AC4 ✅ `frontend/src/lib/housing.test.ts` (accepts budget_status, rejects legacy status)
- AC5 ✅ `HomeHousingCard.test.tsx`, `HousingAffordability.test.tsx` (exact-budget label), fixtures renamed everywhere in the Test plan list
- AC6 ✅ in intent (see Commands; spec regex flaw only)
- AC7 ✅
- AC8 ✅

## Required
None.

## Optional
- Spec fix for the factory: add `\b` before the `status:` alternatives in AC6 so it can pass literally.

Skills: ponytail:ponytail-review ✅
CodeGraph: not used (diff was small; read via git/rg)
