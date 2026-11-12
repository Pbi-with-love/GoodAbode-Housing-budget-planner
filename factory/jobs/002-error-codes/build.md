# Build — 002-error-codes

## Round 1
- Summary: `AppError` now carries a public readonly `code`. Each factory takes an optional `code` argument with a status default, and the new `forbidden` factory returns 403. `toJSON()` returns `{ error, code }`. The error handler adds `invalid_json` and `internal_error` to its own bodies. The OpenAPI `Error` schema has a required `code: string`. `backend/src/` changes are limited to `errors.ts`, `error-handler.ts` and `openapi.ts` (only the `Error` schema).
- Tickets: 01 ✅ · 02 ✅
- TDD:
  - AC1 RED `AppError > <factory> defaults to status N and code X` (5 cases) failed with "expected undefined to be 'bad_request'" (and the same for each code) → GREEN.
  - AC2 RED `AppError > forbidden defaults to status 403 and code forbidden` failed (no `forbidden` factory) → GREEN.
  - AC3 RED `AppError > lets an explicit code win over the default` failed with "expected { error: 'Listing not found' } to deeply equal { error: 'Listing not found', …(1) }" → GREEN.
  - AC4 RED `destination routes > returns a coded 400 for malformed JSON` failed with "expected { error: 'Invalid JSON' } to deeply equal { error: 'Invalid JSON', …(1) }" → GREEN.
  - AC5 RED `errorHandler > returns a coded 500 for unhandled errors` failed with 'expected "spy" to be called with arguments: [ { …(2) } ]' → GREEN. `errorHandler > passes an AppError with an explicit code through` failed the same way → GREEN.
  - AC6 RED `destination routes > returns JSON errors for invalid queries`, `rejects an unknown housing destination…`, `rejects malformed housing ids…` and `returns a coded 404 for unknown routes` failed with "expected { … error } to deeply equal { …(2) }" → GREEN.
  - AC7 RED `OpenAPI Error schema > documents a required string code next to error` failed with "expected undefined to deeply equal { type: 'string' }" → GREEN.
  - AC8: `git diff --stat main..HEAD -- backend/src` lists only `error-handler.ts`, `openapi.ts` and `shared/errors.ts`.
- Verification (verification-before-completion), in `backend/`:
  - `npm run build` → `> tsc` (exit 0).
  - `npx vitest run` → `Tests  193 passed (193)` (exit 0, 23 files).
- Commits: `a002ac2 feat: add machine-readable code to error responses and AppError.forbidden` · `271ef4c docs: document error code in OpenAPI Error schema`
- Skipped / risks: nothing in scope was skipped. Frontend was not touched or run, as the spec says. Merge risk: job 003 also edits `openapi.ts`, but in the HousingSummary schema, and this job changed only the `Error` schema, so a conflict there is unlikely. Clients that compare whole error bodies will now see the extra `code` field.

Skills: superpowers:test-driven-development ✅ · ponytail:ponytail ✅ · superpowers:verification-before-completion ✅ · superpowers:systematic-debugging not needed (no unexpected failures)
CodeGraph: not used. All the target files were in the worktree and the ticket named them, so I read them directly.
