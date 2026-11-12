# Build — 005-listing-response-shape

## Round 1
- Summary: Housing reads (`list`/`get`/`listByIds`) now select and return `owner` (PublicUser or null, published `listing_count`, `avatar_url` null), lifecycle `status`, `deposit`, `available_from` (SQL `to_char`), `published_at`, `created_at`, `updated_at`, via `LEFT JOIN users u` and a correlated published-count subquery. OpenAPI registers `PublicUser` and documents the seven fields on `HousingSummary`. README gets one sentence. The frontend gets a test only; no source changes.
- Tickets: 01 ✅ · 02 ✅ · 03 ✅
- TDD:
  - AC1 RED `maps lifecycle fields and the public owner` failed with "expected undefined to be 'published'" → GREEN
  - AC2 RED `maps a listing without owner, deposit or dates` failed with "expected { id: 'h1', …(12) } to match object { owner: null, deposit: null, …(2) }" → GREEN
  - AC3 RED `get and listByIds return the same fields` failed with "expected undefined to be 'published'" (I added a `listed.status` assert so it can't pass vacuously) → GREEN. RED `selects the owner without private user columns` failed with "expected '\n SELECT h.id, h.location_id,…' to contain 'LEFT JOIN users u ON u.id = h.owner_id'" → GREEN
  - AC4 `keeps the lifecycle status next to budget_status` and the replaced `result.status` asserts passed on the first run. That is expected: the ticket says `summarize()` already spreads the option, so this is a characterization test.
  - AC5 RED `documents PublicUser and the listing lifecycle fields` failed with "Cannot read properties of undefined (reading 'properties')". RED `exposes budget_status next to the lifecycle status` failed with "expected undefined to deeply equal [ Array(4) ]". Both → GREEN
  - AC6 `accepts the listing lifecycle and owner fields` passed on the first run with no source change. This was expected: the ticket calls it a characterization test.
  - AC7: all three commands printed nothing. The extra check `git diff main...HEAD | rg "^\+.*\b(option|value)\.status\b"` also printed nothing.
- Verification (verification-before-completion):
  - backend `npm run build` → exit 0
  - backend `npx vitest run` → `Tests  212 passed (212)`
  - frontend `npm run lint` → exit 0
  - frontend `npm run test:run` → `Tests  127 passed (127)`
  - frontend `npm run build` → `✓ built in 216ms`
- Commits:
  - `5adb1cd feat: return listing owner, lifecycle status, deposit and dates on housing reads`
  - `9d8593a docs: document PublicUser and listing lifecycle fields in OpenAPI`
  - `337a8f4 test: frontend parser accepts listing lifecycle and owner fields`
- Worktree differences from the tickets:
  - On main, job 003's test had a single `'status' in schema.properties` assertion. I renamed that test and replaced the assertion with a positive `status.enum` check, as the ticket intends.
  - The ticket's openapi snippet uses `Record<string, any>`. Backend has no ESLint, so I added no disable comment.
  - The README sentence goes at the end of the paragraph that ends "the options themselves are shared." (lines ~154-158).
  - `backend/tests/unit/openapi.test.ts` (the Error `code` test) is untouched and passes.
- Skipped / risks:
  - **Deploy order is blocking.** Every housing read now selects `h.owner_id/status/deposit/available_from/published_at`, so the live DB must have `0003_user_roles_listing_lifecycle.sql` applied before merge. Without it, every housing read returns a 500. I checked the column names against the worktree's 0003 file; no SQL was run.
  - `users.name` is assumed from `user.repository.ts`.
  - No test runs the SQL against a real Postgres. The fake `sql` only checks text and row mapping.
  - Other test fixtures (service/controller/favorites/collections) don't carry the new fields. That's fine because `tsc` excludes `tests/` and vitest doesn't type-check.
  - `npm ci` printed install-scripts warnings (lifecycle scripts not run). Builds and tests pass anyway.

Skills: superpowers:test-driven-development ✅ · ponytail:ponytail ✅ · superpowers:verification-before-completion ✅ · superpowers:systematic-debugging not needed (no unexpected failures)
