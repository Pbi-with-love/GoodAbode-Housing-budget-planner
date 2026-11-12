# Build — 004-session-lifecycle

## Round 1
- Summary: `authenticate` no longer uses the Redis session cache. It reads `auth_sessions JOIN users` on every call (`getSessionForToken`, which replaces `getUserForToken`) and calls `renewSession` when under 7 days remain. `logout` deletes only the DB row. Added `revokeAllSessions` and `cleanupExpiredSessions` (with repository `deleteUserSessions` and `deleteExpiredSessions`). `startSessionCleanup` runs the cleanup once at startup and then every 24 h on an unref'd timer, and `server.ts` calls it after the DB check.
- Tickets: 01 ✅ · 02 ✅ · 03 ✅
- TDD:
  - AC3 (repo): RED: `getSessionForToken returns the user and the renewal flag`, `… returns null …` and `renewSession extends a live session to 30 days` failed with "TypeError: (intermediate value).getSessionForToken is not a function" (and the same for `renewSession`). → GREEN.
  - AC1/AC3 (service): RED: the suite first failed at import with "Missing required environment variable: DATABASE_URL", because the old service imported `infrastructure/redis.js` → `config.ts`. Run again with dummy env vars, `reads the session from the repository on every call`, `rejects the next request once the session is gone`, `renews a session with less than 7 days left` and `does not renew …` failed with "TypeError: this.authRepo.getUserForToken is not a function". → GREEN.
  - AC7: the existing `logout()` tests passed unchanged.
  - AC4/AC5: RED: `deleteUserSessions deletes only that user's sessions`, `deleteExpiredSessions deletes sessions past expiry`, `revokeAllSessions …` and `cleanupExpiredSessions …` failed with "… is not a function". → GREEN.
  - AC6: RED: `session-cleanup.test.ts` failed with "Cannot find module '../../../src/modules/auth/session-cleanup.js'". → GREEN. `timer.hasRef()` works under vitest fake timers, so real timers weren't needed. Mutation check: removing `.unref()` made `does not keep the process alive` fail, and restoring it made the test pass.
- Verification (verification-before-completion), in `backend/`:
  - `npx vitest run` → `Tests  220 passed (220)` (exit 0, 27 files)
  - `npm run build` → exit 0 (`> tsc`, no errors)
  - repo root: `rg -n '\bredisClient\b|\bSESSION_TTL\b' backend/src/modules/auth backend/tests/unit/auth` → no output (exit 1)
  - repo root: `rg -n '\bstartSessionCleanup\(authService\)' backend/src/server.ts` → `12:  startSessionCleanup(authService);`
- Commits:
  - `91cf7e7 feat: read sessions from the database on every request and renew them when under 7 days remain`
  - `ffa4c9a feat: add revoke-all and expired-session cleanup to the auth service`
  - `234dd58 feat: delete expired sessions daily`
- Skipped / risks:
  - Each authenticated request now makes one DB round trip, plus an UPDATE when the session needs renewal (spec risk).
  - A `renewSession` failure propagates, so that request returns 500. The ticket asked for no try/catch here.
  - `revokeAllSessions` has no caller yet (P2-11).
  - No SQL was run against any database. Files outside scope (config.ts, openapi.ts, package.json, housing) were not touched.

Skills: superpowers:test-driven-development ✅ · ponytail:ponytail ✅ · superpowers:verification-before-completion ✅ · superpowers:systematic-debugging not loaded (no unexpected failure)
