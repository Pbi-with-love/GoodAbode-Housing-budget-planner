# 01: phone and avatar_url on every returned User
**Blocked by:** none
**ACs:** AC5, AC6, AC9, AC10
**Files:**
- modify `backend/src/modules/user/user.model.ts`
- modify `backend/src/modules/user/user.repository.ts` (`createUser`, `getUserCredentials`, `updateName` RETURNING only)
- modify `backend/src/modules/auth/auth.repository.ts` (`getSessionForToken` SELECT only)
- modify `backend/src/modules/auth/auth.service.ts` (`login` user build only; NOT `authenticate()`)
- modify `backend/tests/unit/user/user.repository.test.ts` (create if missing), `backend/tests/unit/auth/auth.repository.test.ts`, `backend/tests/unit/auth/auth.service.test.ts`
- modify `backend/src/openapi.ts` (`User` schema only)

**Done when:**
- [ ] `User` has `phone: string | null` and `avatar_url: string | null`.
- [ ] The 4 SQL sites select/return `phone` (session: `u.phone`) and `NULL AS avatar_url`; tests assert the SQL text.
- [ ] `login` copies `phone` and `avatar_url`; `authenticate` passes them through (test), with no edit to `authenticate()`.
- [ ] `openapi.ts` `User` has `phone: z.string().nullable()`, `avatar_url: z.string().nullable()`.
- [ ] `npx vitest run` and `npm run build` pass in `backend/`.

Read the real worktree files first; main differs from older checkouts (jobs 004, 007, 009).

**Interfaces:**
- Produces: `User = { id; name; email; role; phone: string | null; avatar_url: string | null; created_at }`.
  `UserCredentials` unchanged (`extends User` + `password_hash`). Ticket 02 relies on `User` and on the
  `phone, NULL AS avatar_url` RETURNING fragment.

- [ ] **Step 1: Write failing tests**
  - `user.repository.test.ts` (`sql` as `vi.fn()` resolving `[row]`, pattern of `auth.repository.test.ts`):
    `createUser` and `getUserCredentials` — the joined template strings contain `phone` and `NULL AS avatar_url`.
  - `auth.repository.test.ts`: `getSessionForToken` SQL contains `u.phone` and `NULL AS avatar_url`.
  - `auth.service.test.ts`: `mockUser` gains `phone: '+358401234567', avatar_url: null`.
    `login` → `session.user` equals `mockUser` (has `phone`, `avatar_url`, no `password_hash`).
    `register` → `session.user` equals the `createUser` result.
    `authenticate('tok')` with the session lookup returning a row with `phone: '+358401234567', avatar_url: null`
    → result has those values.
- [ ] **Step 2: Run** `npx vitest run tests/unit/user tests/unit/auth` in `backend/`. Expected: the new assertions FAIL.
  If the `authenticate` test fails because `authenticate()` builds the user field by field, STOP and report
  (job 009 owns that method; spec Risks).
- [ ] **Step 3: Implement**
  - `user.model.ts`: add the two fields to `User`.
  - Append `phone, NULL AS avatar_url` after `role` in `createUser` RETURNING, `getUserCredentials` SELECT and
    `updateName` RETURNING (ticket 02 replaces `updateName`); `u.phone, NULL AS avatar_url` in `getSessionForToken`.
    One-line SQL comment at one site: `-- shortcut: avatar_url is NULL until P4-3 builds it from avatar_key`.
  - `AuthService.login`: add `phone: credentials.phone, avatar_url: credentials.avatar_url` to the built user.
  - `openapi.ts` `User`: add the two nullable fields between `role` and `created_at`.
- [ ] **Step 4: Run** `npx vitest run` and `npm run build` in `backend/`. Expected: all pass. Fix any `User` literal
  in other tests that now misses the fields only if the build type-checks tests.
- [ ] **Step 5: Commit** `feat: return phone and avatar_url on the session user`
