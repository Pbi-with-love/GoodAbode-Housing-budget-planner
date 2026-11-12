# Build — 010-account-phone-avatar

## Round 1
- Summary: `User` gains `phone` and `avatar_url` (always `NULL AS avatar_url`) at all four SQL sites plus `login`; `PATCH /api/account` now takes `{ name?, phone? }` via new `PhoneSchema`, `UpdateProfileSchema` refine, `updateName` → `updateAccount` (repo uses `this.sql(fields)`), OpenAPI updated. `authenticate()` untouched (it returns `session.user` as is).
- Tickets: 01 ✅ · 02 ✅
- TDD: AC1 RED `PhoneSchema` cases failed with "Cannot read properties of undefined (reading 'safeParse')" → GREEN · AC2 RED same → GREEN · AC3/AC4 RED `updateAccount` tests failed (method missing) → GREEN · AC5 RED `getSessionForToken`/`createUser`/`getUserCredentials` SQL assertions failed (fragment missing) → GREEN · AC6 RED login `toEqual(mockUser)` failed (phone dropped) → GREEN; register/authenticate pass-through tests pass unchanged (as expected, no code change).
- Verification (verification-before-completion): `npx vitest run` → `Tests  339 passed (339)` (37 files); `npm run build` → exit 0; AC7 `rg -n '\bupdateName\b' backend/src backend/tests frontend/src` → no output; AC9 `git diff --name-only main...HEAD -- backend/src/app.ts backend/src/middleware backend/migrations frontend` → no output; no `authenticate` line in the auth.service.ts diff.
- Commits: `f1b1f1a feat: return phone and avatar_url on the session user` · `7b64986 feat: PATCH /api/account accepts name and phone`
- Skipped / risks:
  - Another process wrote into this worktree while I worked. It added the `updateAccount` service and repository tests, and appended a second, duplicate `PhoneSchema` to `user.schema.ts`. I deleted the duplicate and kept my version. I reviewed the tests it added and kept them as written. The reviewer should glance at the tests and the `PhoneSchema` in `user.schema.ts`.
  - Spec AC1 says "31-char string" while ticket 02 uses 32 chars. Both exceed the 30 limit; tests use the 32-char one.
  - No controller/route test exists for the account endpoint; AC7 is covered by `rg` plus build.
  - Needs migration 0003 applied before deploy.
  - `tsconfig` excludes tests, so no type-check of test `User` literals.
  - CodeGraph: unavailable at start (connected later; I used Read/Grep/Bash).

Skills: superpowers:test-driven-development ✅ · ponytail:ponytail ✅ (hook-loaded) · superpowers:verification-before-completion ✅

## Round 2
- Summary: removed the duplicate `PhoneSchema` / `UpdateProfileSchema` describe blocks from `auth.schema.test.ts`.
- Review items: code#1 fixed in `2e2a82a` · security optional `sql(fields, "name", "phone")` skipped: tsc rejects the readonly column tuple against the typed `Helper`, and `UpdateProfileSchema` already strips unknown keys.
- Verification: `npx vitest run` -> `Tests  321 passed (321)`; `npm run build` -> exit 0.
