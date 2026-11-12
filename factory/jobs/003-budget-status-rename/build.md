# Build — 003-budget-status-rename

## Round 1
- Summary: housing summaries now carry `budget_status` instead of `status`. The rename covers `summarize()` and the
  `HousingSummary` type, one line of `HousingSummarySchema` in openapi.ts, and README.md. On the frontend it covers the
  `HousingOption` type, the `isHousingOption` check, every reader (affordability, HomeHousingCard,
  HousingAffordability, SavedHousingCard, HomePage) and all fixtures. Favorites, collections and the housing controller
  call `summarize()`, so they were not edited.
- Tickets: 01 ✅ · 02 ✅
- TDD:
  - AC1 RED: the 4 `summarize()` budget cases in `housing.model.test.ts` failed with "expected undefined to be
    'no_budget'" (and the same for 'within' and 'over'). GREEN.
  - AC2 RED: `FavoritesService > list() > loads favorited ids and enriches them as budget summaries` failed with
    "expected undefined to be 'no_budget'". GREEN.
  - AC3 RED: `openApiDocument HousingSummary > exposes budget_status and no status` failed with "expected undefined
    to deeply equal [ 'no_budget', 'within', 'over' ]". GREEN.
  - AC4 RED: `readOptions > accepts an option with budget_status` failed with "Error: The server returned an invalid
    housing option.", and `rejects the legacy status field` failed with "expected [Function] to throw an error".
    GREEN.
  - AC5 RED: after the fixture rename, 4 HomeHousingCard tests (Within/Over badges, green/red BudgetStatus) failed,
    and so did `affordabilityLabel > describes the backend's exact-budget rule…`. ExplorePage and favoritesService
    fixtures were rejected by the parser. 10 failed out of 126. GREEN.
- Verification (verification-before-completion), fresh run after the last commit:
  - backend `npm run build` → exit 0; `npx vitest run` → `Tests  182 passed (182)`
  - frontend `npm run lint` → exit 0; `npm run test:run` → `Tests  126 passed (126)`; `npm run build` →
    `✓ built in 167ms`
  - AC7 `git diff --name-only main...HEAD` lists no errors.ts, error-handler.ts or migrations/.
    `git diff main...HEAD -- backend/src/openapi.ts` shows exactly
    `-    status: z.enum(['no_budget', 'within', 'over']),` / `+    budget_status: z.enum(['no_budget', 'within', 'over']),`.
    The diff contains 0 `AppError` lines.
  - AC6, see the risk below. The literal command prints 18 lines. Every one of them contains `budget_status`
    (`… | grep -vc budget_status` → `0`). The same regex with `\b` before both `status:` alternatives prints
    nothing (rg exit 1).
- Commits: `3ee8392 refactor: rename housing summary budget status to budget_status` ·
  `2c3963e refactor: read budget_status from housing options in the frontend`
- Skipped / risks:
  - **AC6 cannot print nothing as written.** Its `status: ['"](no_budget|within|over)` and
    `status: z\.enum\(\['no_budget'` alternatives have no word boundary, so they match the new `budget_status: …`
    lines. That includes the openapi.ts line the spec itself requires. Its intent (no legacy `status` budget key left)
    is met, and the `\b`-bounded variant above shows it. Reviewers should use that variant, or the spec should be
    fixed.
  - The AC4 legacy fixture sets `legacy.status = "within"` by assignment instead of an object literal, so AC6 does not
    flag the test itself.
  - This is a breaking wire change with no `status` alias, as the spec says.
  - The OpenAPI test is at `backend/tests/unit/openapi/openapi.test.ts`, so it does not collide with job 002's
    `tests/unit/openapi.test.ts`.
  - Test descriptions that say "status" were left unchanged (grill #6).
- Review items: n/a (round 1)

Skills: superpowers:test-driven-development ✅ · ponytail:ponytail ✅ · superpowers:verification-before-completion ✅ · superpowers:systematic-debugging not needed (no unexpected failures; the one lint error was my own unused destructure in the new test)
CodeGraph: used (codegraph_explore on summarize / HousingSummarySchema / isHousingOption / readOptions)
