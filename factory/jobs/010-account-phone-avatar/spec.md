# Account phone and avatar_url (P2-10)

## Problem
`User` has no `phone` or `avatar_url`, and `PATCH /api/account` only accepts `{ name }` (required). API-PLAN-02 §4
defines `UserSchema` with `phone` and `avatar_url` (both nullable) and `PATCH /api/account` with body `{ name?, phone? }`.
Migration 0003 (on main) already adds nullable `users.phone` and `users.avatar_key`.

## Proposed behaviour
For the signed-in user (API-PLAN-02 §4 `UserSchema`, endpoint table lines 98-99):

- **User shape.** `User` (`user.model.ts`) gains `phone: string | null` and `avatar_url: string | null`. Every place that
  returns a `User` includes both: register (`createUser` RETURNING), login (`getUserCredentials` SELECT plus the
  field-by-field build in `AuthService.login`), session (`getSessionForToken` in `auth.repository.ts`), and the account
  update. So `GET /api/session`, login/register `AuthSession.user` and the PATCH response all carry them.
- **avatar_url is always `null` in this job**, written as `NULL AS avatar_url` in each SQL select/returning. Nothing
  writes `avatar_key` yet; building the URL needs the media storage wired in `app.ts` (off-limits) and P4-3 owns it.
- **`PATCH /api/account`** (behind `authenticate`, user from `req.user`) accepts `{ name?, phone? }`:
  - `name`: `NameSchema` (trimmed, 1–100). `null` → 400.
  - `phone`: `null` or a string. Trimmed; `''` → `null`. Otherwise allowed chars are an optional leading `+`, digits,
    spaces, `-`, `(`, `)`; 6–15 digits; at most 30 chars. Failure → 400 `Phone number is invalid.`. Stored trimmed,
    not normalised.
  - An omitted field is unchanged. `phone: null` (or `''`) sets the column to NULL.
  - Neither field present (`{}`, unknown keys only; Zod strips unknown keys) → 400 `Provide name or phone to update.`.
  - Success → 200 with the full updated `User`. Row missing → 404 (as today).
- **Rename** `updateName` → `updateAccount` in `UserRepository`, `AuthService`, `AuthController` and the route line.
  `UpdateProfileSchema` keeps its name. `PhoneSchema` lives in `user.schema.ts` next to `NameSchema`.
- **OpenAPI** (`openapi.ts`, only the `User` schema and the `/api/account` path): `User` gets `phone` and `avatar_url`
  (`z.string().nullable()`); the PATCH body becomes `{ name?: string, phone?: string | null }`, description
  "Update the current user's name and/or phone".
- Frontend: no change. `frontend/src/lib/auth.ts` ignores unknown keys; the account page's `{ name }` request stays valid.

The builder must read the real worktree files first (`user.model.ts`, `user.repository.ts`, `user.schema.ts`,
`auth.schema.ts`, `auth.service.ts`, `auth.controller.ts`, `auth.routes.ts`, `auth.repository.ts`, `openapi.ts` and
their tests); main differs from older checkouts (jobs 004, 007, 009).

## Out of scope
- Writing `avatar_key`, building `avatar_url` from it, `PUT /api/account/avatar` (P4-3).
- `PublicUser` / `GET /api/users/{id}` (P2-9).
- Frontend phone field or avatar UI; frontend types.
- `AuthService.authenticate()`, `backend/src/middleware/`, `app.ts`, other `openapi.ts` sections (job 009 owns them).
- Phone normalisation, uniqueness or verification. Any migration or SQL run against a database.

## Acceptance criteria
- [ ] AC1: `PhoneSchema`: `null` → `null`; `''` and `'   '` → `null`; `' +358 40 123 4567 '` → `'+358 40 123 4567'`;
  `'(040) 123-4567'` accepted; `'12345'` (5 digits), a 16-digit string, `'abc123456'`, `'+-------'`, `'1+23456789'`
  and a 31-char string rejected with `Phone number is invalid.`; `4012345678` (number) rejected (unit test,
  `auth.schema.test.ts`).
- [ ] AC2: `UpdateProfileSchema`: `{ name: 'Jane' }` → `{ name: 'Jane' }` (no `phone` key); `{ phone: null }` →
  `{ phone: null }`; `{ name: 'Jane', phone: '0401234567' }` passes; `{}` and `{ email: 'x@y.z' }` rejected with
  `Provide name or phone to update.`; `{ name: null }` and `{ name: '' }` rejected (unit test).
- [ ] AC3: `AuthService.updateAccount(id, body)` calls `userRepo.updateAccount(id, parsedFields)` with exactly the
  provided fields (`{ name: 'Jane' }`, `{ phone: null }`, `{ phone: '+358401234567' }`) and returns the repository
  user; invalid body → 400 `AppError` with the first Zod message and the repository not called; repository returns
  `undefined` → 404 (unit test, `auth.service.test.ts`).
- [ ] AC4: `UserRepository.updateAccount` issues one `UPDATE users SET … updated_at = NOW() WHERE id = …` that sets
  only the given columns and `RETURNING` includes `phone` and `NULL AS avatar_url` (unit test with `sql` as `vi.fn()`,
  `user.repository.test.ts`).
- [ ] AC5: `createUser` RETURNING and `getUserCredentials` SELECT include `phone` and `NULL AS avatar_url`
  (`user.repository.test.ts`); `getSessionForToken` SELECT includes `u.phone` and `NULL AS avatar_url`
  (`auth.repository.test.ts`).
- [ ] AC6: `AuthService.login` returns a `user` with `phone` and `avatar_url` copied from the credentials row and no
  `password_hash`; `register` returns the `createUser` user unchanged (incl. `phone: null, avatar_url: null`);
  `authenticate` returns a user whose `phone` and `avatar_url` equal the session row's (unit tests).
- [ ] AC7: `PATCH /api/account` is routed to `controller.updateAccount` behind `authenticate`; the controller passes
  `req.user.id` and `req.body` and responds 200 with the result. From the repo root,
  `rg -n '\bupdateName\b' backend/src backend/tests frontend/src` prints nothing.
- [ ] AC8: `openapi.ts` `User` schema has `phone` and `avatar_url` (nullable strings) and the `/api/account` PATCH body
  has optional `name` and optional nullable `phone`; `openApiDocument` builds (covered by `npm run build` / any
  existing openapi test).
- [ ] AC9: Scope guard, from the repo root:
  `git diff --name-only main...HEAD -- backend/src/app.ts backend/src/middleware backend/migrations frontend` prints
  nothing. Reviewer check: the `auth.service.ts` diff does not touch the body of `authenticate()`.
- [ ] AC10: In `backend/`, `npm run build` and `npx vitest run` pass.

## Risks
- If main's `AuthService.authenticate()` builds the user field by field (not a spread of the session row), `phone`
  and `avatar_url` would be dropped and AC6 fails without editing `authenticate()`. Builder: check first; if so, stop
  and report rather than edit it (job 009 owns that method). Most likely the repository maps the row and the service
  passes it through.
- `User` gains two required fields: any `User` object literal in tests (incl. job 009's new
  `tests/unit/middleware/authenticate.test.ts`) needs `phone`/`avatar_url` if tests are type-checked. Vitest doesn't
  type-check; `npm run build` does only if `tsconfig` includes `tests/`. Whichever of 009/010 merges second fixes it.
- `auth.service.test.ts` is also edited by job 009 (invalid-token test): small merge conflict possible.
- `${this.sql(fields)}` must work with the `vi.fn()` sql mock (the helper is a plain call, not a tagged template). If
  awkward to test, fall back to fixed SQL: `name = COALESCE(${name ?? null}, name)`,
  `phone = CASE WHEN ${hasPhone} THEN ${phone ?? null} ELSE phone END`.
- Deploy: requires migration 0003 applied (columns exist); the human applies it before deploy, as for jobs 007/005.

## Test plan
- Change `backend/tests/unit/auth/auth.schema.test.ts`: add `PhoneSchema` and `UpdateProfileSchema` cases (AC1, AC2).
- Change `backend/tests/unit/auth/auth.service.test.ts`: `mockUser` gains `phone: null, avatar_url: null`; rename the
  `updateName()` block to `updateAccount()` with AC3 cases; login/register/authenticate assertions for AC6.
- Change `backend/tests/unit/user/user.repository.test.ts` (from job 007; create it if missing, `sql` as `vi.fn()`):
  AC4, AC5.
- Change `backend/tests/unit/auth/auth.repository.test.ts`: session SQL contains `u.phone` and `NULL AS avatar_url` (AC5).
- Controller/route test if one exists for the account endpoint (AC7); otherwise AC7 is the `rg` command plus build.
- Commands, inside `backend/` (run `npm ci` first in a fresh worktree): `npx vitest run` and `npm run build`.
  From the repo root: the AC7 `rg` and AC9 `git diff` commands.

Skills: superpowers:brainstorming ✅ · superpowers:writing-plans ✅
