# Session lifecycle: no stale session cache, sliding renewal, daily cleanup

## Problem
`AuthService.authenticate` caches `session:<sha256>` → User in Redis for 15 minutes. Deleting a session or changing a
user's row leaves the cached user valid for up to 15 minutes, so a role change, account lock or "end all sessions"
does not take effect immediately. A Redis outage at the moment of a revoke makes this worse. Sessions also expire a
hard 30 days after login however active the user is, and expired rows are never deleted.

## Proposed behaviour
For every client that sends a bearer token (API-PLAN-02 §3, "Authentication and sessions"):
- **Every request reads the DB** (§3 item 2, line 53). `authenticate` drops the Redis session cache. It looks up
  `auth_sessions JOIN users` by token hash with `expires_at > NOW()` on every call. A deleted session, or a change to
  the user's row, is seen on the next request. `logout` deletes only the DB row. Redis stays for the housing list cache.
- **Sliding renewal** (§3 item 3). The lookup also returns `needs_renewal = s.expires_at < NOW() + INTERVAL '7 days'`.
  When it is true, the service calls `renewSession(tokenHash)`, which sets `expires_at = NOW() + INTERVAL '30 days'`
  for that token and only while `expires_at > NOW()`. The token doesn't change and the response doesn't change.
- **End all of a user's sessions** (§3 item 4). Add `AuthService.revokeAllSessions(userId): Promise<number>` →
  `AuthRepository.deleteUserSessions(userId)` (`DELETE FROM auth_sessions WHERE user_id = …`). Because nothing is
  cached, the user's next request gets 401. P2-11 and any later lock or password change call this.
- **Daily cleanup** (§3 item 5). Add `AuthService.cleanupExpiredSessions(): Promise<number>` →
  `AuthRepository.deleteExpiredSessions()` (`DELETE FROM auth_sessions WHERE expires_at < NOW()`).
  `startSessionCleanup(authService)` in `backend/src/modules/auth/session-cleanup.ts` runs it once immediately and
  then every 24 h on an unref'd timer, and logs failures with `console.error` without crashing. `server.ts` calls it
  after the DB check.

Repository changes: `getUserForToken` is renamed `getSessionForToken(tokenHash): Promise<{ user: User; needsRenewal:
boolean } | null>`. Add `renewSession`, `deleteUserSessions` and `deleteExpiredSessions`. No schema change and no
migration.

## Out of scope
- `role` on User and register (P1-2). Optional auth, requireRole and the `session_invalid` code (P1-3). The admin role
  endpoint (P2-11). `req.sessionId`.
- An account-lock column or endpoint, and password change: neither exists yet.
- `GET /api/sessions` and `DELETE /api/sessions/{id}`. Cookies or CSRF.
- Indexes on `auth_sessions(user_id)` or `(expires_at)`.
- Any frontend change: the frontend doesn't act on `expires_at`.

## Acceptance criteria
- [ ] AC1: `authenticate` queries the repository on every call. With the same token called twice, `getSessionForToken`
  is called twice. If the second lookup returns a changed user, the second call returns that user. If it returns
  `null`, the second call throws a 401 `AppError` with message `Session was not found or has expired.` (unit test).
- [ ] AC2: The auth module no longer uses Redis. From the repo root,
  `rg -n '\bredisClient\b|\bSESSION_TTL\b' backend/src/modules/auth backend/tests/unit/auth` prints nothing. Today it
  matches `auth.service.ts` lines 3, 11, 72, 88, 115 and the `redisClient:` mock in `auth.service.test.ts` line 16.
- [ ] AC3: Renewal. When `getSessionForToken` returns `needsRenewal: true`, `authenticate` calls `renewSession` once
  with the same 64-hex token hash and returns the user. When it is `false`, `renewSession` is not called (unit test).
  Repository test: the `getSessionForToken` SQL contains `s.expires_at > NOW()` and
  `s.expires_at < NOW() + INTERVAL '7 days' AS needs_renewal`, and maps a row to
  `{ user: { id, name, email, created_at }, needsRenewal }` with no `needs_renewal` key on `user`. The `renewSession`
  SQL contains `SET expires_at = NOW() + INTERVAL '30 days'` and `expires_at > NOW()`, and passes the token hash.
- [ ] AC4: `revokeAllSessions(userId)` calls `deleteUserSessions(userId)` and returns its count (unit test).
  Repository test: the SQL contains `DELETE FROM auth_sessions WHERE user_id =`, passes `userId` as the only value,
  and returns `result.count`.
- [ ] AC5: `cleanupExpiredSessions()` calls `deleteExpiredSessions()` and returns its count (unit test). Repository
  test: the SQL contains `DELETE FROM auth_sessions WHERE expires_at < NOW()`, passes no values, and returns `result.count`.
- [ ] AC6: `startSessionCleanup(service)` calls `cleanupExpiredSessions` once immediately, a second time after
  advancing fake timers by 24 h, and not before. A rejected cleanup is logged through `console.error` and doesn't stop
  the next run. The returned timer is unref'd (unit test with `vi.useFakeTimers()`).
  `rg -n '\bstartSessionCleanup\(authService\)' backend/src/server.ts` prints exactly one line. Today it prints nothing.
- [ ] AC7: `logout` still deletes the session by token hash and returns the repository's boolean (the existing
  logout tests pass unchanged).
- [ ] AC8: In `backend/`, `npm run build` and `npx vitest run` pass.

## Risks
- Every authenticated request now makes one DB round trip to Supabase where a Redis hit used to suffice. The query
  uses the unique `token_hash` index. If latency matters later, re-add a cache only together with a revocation design
  that survives a Redis outage.
- With several API instances, cleanup runs once per instance per day. The DELETE is idempotent, so this is harmless.
- Without an index on `auth_sessions.user_id` or `expires_at`, the revoke and the cleanup scan the whole table. That's
  fine at the current size.

## Test plan
- Change `backend/tests/unit/auth/auth.service.test.ts`: remove the Redis mock and rename the repo mock to
  `getSessionForToken` returning `{ user: mockUser, needsRenewal: false }`. Add `renewSession`, `deleteUserSessions` and
  `deleteExpiredSessions` mocks. Add tests for AC1, AC3, AC4 and AC5.
- Add `backend/tests/unit/auth/auth.repository.test.ts`, with `sql` as a `vi.fn()` (pattern:
  `tests/unit/health/health.controller.test.ts`). Assert the SQL text in
  `mock.calls[0][0].join('?').replace(/\s+/g, ' ')`, the values in `mock.calls[0].slice(1)`, and the return mapping,
  for AC3, AC4 and AC5.
- Add `backend/tests/unit/auth/session-cleanup.test.ts` with fake timers (AC6).
- Commands (in `backend/`): `npm ci` (fresh worktree), `npx vitest run`, `npm run build`. From the repo root, the AC2
  and AC6 `rg` commands.

Skills: superpowers:brainstorming ✅ · superpowers:writing-plans ✅
