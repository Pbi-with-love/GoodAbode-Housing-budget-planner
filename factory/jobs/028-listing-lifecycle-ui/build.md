# Build — 028-listing-lifecycle-ui

## Round 1
- Summary: `/housing` now loads the caller's own listings for signed-in landlords and admins (falling back to the
  public search on 403), labels every lifecycle status, and drives publish / mark-rented / archive with inline backend
  errors. The session user type gained tolerant `role`, `phone` and `avatar_url`; a missing role means tenant.
- Tickets: 01 ✅ · 02 ✅ · 03 ✅ · 04 ✅
- TDD:
  - AC1 RED `src/lib/auth.test.ts` — `TypeError: userRole is not a function` (6 failed) → GREEN 7/7.
  - AC2–AC4 RED `src/services/housingService.test.ts` — `service.transitionListing is not a function`,
    `service.fetchMyListings is not a function`, errors without `status` (8 failed) → GREEN 16/16.
  - AC5–AC8 RED `src/pages/HousingPage.test.tsx` — `listHousingOptions` returned undefined for the landlord path and
    no badge rendered (4 failed) → GREEN 12/12.
  - AC9–AC11 RED `src/pages/HousingPage.test.tsx` — no button with name `Publish` in a row (7 failed) → GREEN 20/20.
- Verification (verification-before-completion), run inside `frontend/`:
  - `npm ci` → `added 243 packages, and audited 244 packages in 2s`
  - `npm run lint` → `eslint .` with no output, `LINT_EXIT=0`
  - `npm run test:run` → `Test Files  23 passed (23)` / `Tests  174 passed (174)`, `TEST_EXIT=0`
  - `npm run build` → `✓ 136 modules transformed.` … `✓ built in 184ms`, `BUILD_EXIT=0`
- Commits: `1c866cd feat: parse the v2 session fields and spec the /housing lifecycle` ·
  `f3b7061 feat: add listing transition and my-listings service calls` ·
  `e4c23a8 feat: load landlord and admin listings with status badges on /housing` ·
  `b19f52c feat: publish, mark rented and archive listings from /housing`
- Skipped / risks:
  - `AuthUser.role`, `phone`, `avatar_url` are optional on purpose: `authService.test.ts` asserts `toEqual` against a
    fixture with no new keys, so the parser never injects defaults. `userRole()` supplies `tenant`.
  - Public-search listings keep the pre-existing Edit/Delete buttons for every viewer (out of scope); the new
    transition buttons are owner/admin gated.
  - No backend change, no migration, no dependency added.
  - The `factory/board.json` state is left to the orchestrator.

Skills: superpowers:test-driven-development ❌ unavailable (not installed in this session; red → green followed by
hand per AC) · ponytail:ponytail ❌ unavailable (same; minimal diffs, no new dependency) ·
superpowers:verification-before-completion ❌ unavailable (same; the three repo commands were run and exit codes
captured with `pipefail`)
