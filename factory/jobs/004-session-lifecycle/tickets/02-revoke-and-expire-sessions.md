# 02: Revoke all of a user's sessions and delete expired sessions
**Blocked by:** 01
**ACs:** AC4, AC5, AC8
**Files:** modify `backend/src/modules/auth/auth.repository.ts`, `backend/src/modules/auth/auth.service.ts`,
`backend/tests/unit/auth/auth.repository.test.ts`, `backend/tests/unit/auth/auth.service.test.ts`
**Done when:**
- [ ] The four new tests below pass
- [ ] `cd backend && npx vitest run && npm run build` exit 0

**Spec:** `factory/jobs/004-session-lifecycle/spec.md`.

**Global constraints:** Never run SQL against any database. No migration and no index. `revokeAllSessions` has no
caller yet: P2-11 wires it. Don't add an endpoint.

**Review focus:** `deleteUserSessions` must filter on `user_id`. A missing or wrong `WHERE` would log out every user.
The test pins both the SQL text and the single value.

**Interfaces:**
- Consumes from 01: `fakeSql`, `text` and `values` in `auth.repository.test.ts`, and the repo mock in `createMockRepos`.
- Produces for 03: `AuthService.cleanupExpiredSessions(): Promise<number>`.
- Also produces: `AuthService.revokeAllSessions(userId: string): Promise<number>`,
  `AuthRepository.deleteUserSessions(userId: string): Promise<number>` and
  `AuthRepository.deleteExpiredSessions(): Promise<number>`.

## Task 1: Repository and service methods

- [ ] **Step 1: Write the failing tests.** For the repository, the fake returns `Object.assign([], { count: 3 })` and
  `const userId = '550e8400-e29b-41d4-a716-446655440000'`:
  - `deleteUserSessions deletes only that user's sessions`: `text(sql)` contains
    `DELETE FROM auth_sessions WHERE user_id = ?`, `values(sql)` equals `[userId]`, and the result is `3`.
  - `deleteExpiredSessions deletes sessions past expiry`: `text(sql)` contains
    `DELETE FROM auth_sessions WHERE expires_at < NOW()`, `values(sql)` equals `[]`, and the result is `3`.

  For the service, add `deleteUserSessions: vi.fn().mockResolvedValue(2)` and
  `deleteExpiredSessions: vi.fn().mockResolvedValue(5)` to `createMockRepos`:
  - `revokeAllSessions deletes every session of the user`: the result is `2`, and `deleteUserSessions` was called with
    `mockUser.id`.
  - `cleanupExpiredSessions deletes expired sessions`: the result is `5`, and `deleteExpiredSessions` was called once.
- [ ] **Step 2: Run and confirm they fail.** Run `cd backend && npx vitest run tests/unit/auth`. Expected: FAIL,
  because the methods don't exist.
- [ ] **Step 3: Implement** the four methods with the signatures above. The repository methods return `result.count`,
  the same way `deleteSession` does. The service methods delegate to them.
- [ ] **Step 4: Verify.** Run `npx vitest run && npm run build`. Expected: everything passes.
- [ ] **Step 5: Commit.** `git commit -m "feat: add revoke-all and expired-session cleanup to the auth service"`
