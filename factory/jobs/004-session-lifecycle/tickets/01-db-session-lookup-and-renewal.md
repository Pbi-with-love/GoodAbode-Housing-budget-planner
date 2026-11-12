# 01: Read the session from the DB on every request, with sliding renewal
**Blocked by:** none
**ACs:** AC1, AC2, AC3, AC7, AC8
**Files:** modify `backend/src/modules/auth/auth.repository.ts`, `backend/src/modules/auth/auth.service.ts`,
`backend/src/server.ts` (comment only), `backend/tests/unit/auth/auth.service.test.ts`; create
`backend/tests/unit/auth/auth.repository.test.ts`
**Done when:**
- [ ] The new and changed tests below pass, and the existing `logout()` tests pass unchanged
- [ ] From the repo root, `rg -n '\bredisClient\b|\bSESSION_TTL\b' backend/src/modules/auth backend/tests/unit/auth` prints nothing
- [ ] `cd backend && npx vitest run && npm run build` exit 0

**Spec:** `factory/jobs/004-session-lifecycle/spec.md`. The reasons for each choice are in `grill.md`.

**Global constraints:**
- Never run SQL or migrations against any database. No schema change and no new dependency.
- Redis stays for the housing cache. Don't touch `infrastructure/redis.ts` or `housing.service.ts`.
- Don't add `role`, `req.sessionId`, optional auth or error codes. Those are P1-2 and P1-3.

**Review focus:**
- `needs_renewal` must not leak into `req.user`, which `GET /api/session` returns as is. The mapping test pins this.
- `renewSession` must not revive a session that expired between the lookup and the update. The `expires_at > NOW()`
  guard is pinned in the repository test.

**Interfaces, produced for tickets 02 and 03:**
- `AuthRepository.getSessionForToken(tokenHash: string): Promise<{ user: User; needsRenewal: boolean } | null>`. This
  replaces `getUserForToken`.
- `AuthRepository.renewSession(tokenHash: string): Promise<void>`
- In `auth.repository.test.ts`, the helpers `fakeSql(result: unknown)` (a `vi.fn().mockResolvedValue(result)` cast to
  `postgres.Sql`), `text(sql)` (`mock.calls[0][0].join('?').replace(/\s+/g, ' ')`) and `values(sql)`
  (`mock.calls[0].slice(1)`). Use the pattern in `tests/unit/health/health.controller.test.ts`.

## Task 1: Repository lookup with `needs_renewal`, and `renewSession`

- [ ] **Step 1: Write the failing tests** in `backend/tests/unit/auth/auth.repository.test.ts`, under
  `describe('AuthRepository')`:
  - `getSessionForToken returns the user and the renewal flag`: the fake returns
    `[{ id, name, email, created_at, needs_renewal: true }]`. Expect the result to `toEqual`
    `{ user: { id, name, email, created_at }, needsRenewal: true }`. Expect `text(sql)` to contain
    `s.expires_at > NOW()` and `s.expires_at < NOW() + INTERVAL '7 days' AS needs_renewal`. Expect `values(sql)` to
    equal `['h'.repeat(64)]`.
  - `getSessionForToken returns null when no session matches`: the fake returns `[]`, so the result is `null`.
  - `renewSession extends a live session to 30 days`: `text(sql)` contains
    `SET expires_at = NOW() + INTERVAL '30 days'` and `WHERE token_hash = ? AND expires_at > NOW()`, and `values(sql)`
    equals `[hash]`.
- [ ] **Step 2: Run them and confirm they fail.** Run `cd backend && npm ci && npx vitest run tests/unit/auth/auth.repository.test.ts`.
  Expected: FAIL, because `getSessionForToken` is not a function.
- [ ] **Step 3: Implement.** In `auth.repository.ts`, rename `getUserForToken` to `getSessionForToken`. Add
  `s.expires_at < NOW() + INTERVAL '7 days' AS needs_renewal` to the select. Destructure `needs_renewal` out of the row
  so `user` holds only `id, name, email, created_at`. Add `renewSession` with the `UPDATE` above, written on one line
  so the normalised text matches.
- [ ] **Step 4: Run the repository tests.** Expected: PASS.

## Task 2: `authenticate` without Redis, plus renewal

- [ ] **Step 1: Update `backend/tests/unit/auth/auth.service.test.ts`.** Delete the `vi.mock('../../../src/infrastructure/redis.js', …)`
  block (lines 14-21). In `createMockRepos`, replace `getUserForToken` with
  `getSessionForToken: vi.fn().mockResolvedValue({ user: mockUser, needsRenewal: false })` and add
  `renewSession: vi.fn().mockResolvedValue(undefined)`. Point the two existing `authenticate()` tests at
  `getSessionForToken`. The 401 test uses `mockResolvedValueOnce(null)`. Add these tests under `describe('authenticate()')`:
  - `reads the session from the repository on every call`: the mock resolves `{ user: mockUser, … }` and then
    `{ user: { ...mockUser, name: 'Jane' }, needsRenewal: false }`. Authenticate the same token twice. Expect
    `getSessionForToken` to have been called 2 times and the second result's `name` to be `'Jane'`.
  - `rejects the next request once the session is gone`: the first lookup resolves, the second resolves `null`. The
    second call rejects with a 401 `AppError` with message `'Session was not found or has expired.'`.
  - `renews a session with less than 7 days left`: the lookup resolves `needsRenewal: true`. The result `toEqual(mockUser)`.
    `renewSession` was called once with the same argument that `getSessionForToken` received, which matches
    `/^[0-9a-f]{64}$/`.
  - `does not renew a session with 7 or more days left`: the default mock. `renewSession` was not called.
- [ ] **Step 2: Run and confirm they fail.** Run `npx vitest run tests/unit/auth/auth.service.test.ts`.
  Expected: FAIL. The current service calls `getUserForToken` and Redis.
- [ ] **Step 3: Implement in `auth.service.ts`.** Remove the `redisClient` import, `SESSION_TTL`, and all cache reads,
  writes and the `del` in `logout`. `authenticate` hashes the token and calls `getSessionForToken`. On `null` it throws
  the same 401. If `needsRenewal` is true it awaits `renewSession(tokenHash)`, with no try/catch. It returns `session.user`.
  In `server.ts`, change the comment at lines 12-13 so it says Redis caches only housing lists.
- [ ] **Step 4: Verify.** Run `npx vitest run && npm run build` in `backend/`, then run the AC2 `rg` from the repo root.
  Expected: everything passes and `rg` prints nothing.
- [ ] **Step 5: Commit.** `git add` the five files, then
  `git commit -m "feat: read sessions from the database on every request and renew them when under 7 days remain"`.
