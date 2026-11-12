# Grill: 004-session-lifecycle (P1-1, API-PLAN-02 §3)

CodeGraph: used (auth.service.ts, auth.repository.ts, authenticate.ts, app.ts, server.ts, redis.ts, auth tests).

## Settled

1. How do role changes and locks take effect immediately, given the 15-min Redis cache in `AuthService.authenticate`?
   → Remove the session cache. `authenticate` reads `auth_sessions JOIN users` on every request, as the plan states.
   → Source: API-PLAN-02 §3 line 53 "Because role is read from the DB on every request, role changes and account
   locks take effect immediately." repo.md says any session job must handle that cache.
2. Does anything else read or write `session:<hash>` keys?
   → No. Only `auth.service.ts` lines 68, 88, 115. Redis stays for the housing list cache (`housing.service.ts`).
   → Source: grep on `session:|SESSION_TTL`.
3. Sliding renewal rule? → If less than 7 days remain, set `expires_at = now + 30 days`. Source: §3 item 3.
4. Cleanup rule? → Daily `DELETE FROM auth_sessions WHERE expires_at < now()`. Source: §3 item 5.
5. Does the frontend expire a session locally from `expires_at`? → No. `frontend/src/lib/auth.ts` only type-checks it
   as a string. A server-side renewal needs no frontend change, and the token itself doesn't change.
6. Is there an account-lock column? → No. Not in `docs/database/schema.md` and not in migration 0003 on main (job 001
   adds role, phone, avatar_key only). Locking is not a backlog item. This job only provides "end all of a user's
   sessions", which P2-11 (admin role change) and a future lock or password change call.
7. Do the auth files differ on `main`? → No. Job 002 changed only `errors.ts`, `error-handler.ts` and `openapi.ts`.
   Job 003 touched housing. Source: `factory/jobs/002-error-codes/build.md`.
8. Is any DB available in tests? → No. Repositories are tested with a `vi.fn()` standing in for `sql`, as
   `tests/unit/health/health.controller.test.ts` does.

## Assumed

- One DB round trip per authenticated request instead of a Redis hit is acceptable. `token_hash` is unique, so the
  lookup uses an index. Approver: this trades some latency to Supabase for correctness. See Risks in spec.md.
- The renewal check runs in SQL (`s.expires_at < NOW() + INTERVAL '7 days' AS needs_renewal`), so the DB clock decides
  and there's no parsing of postgres.js timestamps in JS.
- Renewal is a second query, run only when `needs_renewal` is true (at most about once every 23 days per session). It
  has no try/catch: a DB error there fails the request the same way the lookup would.
- `renewSession` guards with `AND expires_at > NOW()`, so it can't revive a session that expired between the two
  queries. A session revoked in that window has no row, so the update touches 0 rows.
- Cleanup runs inside the API process: once at startup and then every 24 h (`setInterval(...).unref()`). Errors are
  logged with `console.error` and never crash the process. Running at startup covers restarts more often than daily.
  With more than one instance it runs more than once, which is harmless because the DELETE is idempotent.
- `revokeAllSessions(userId)` is added now with no caller. P2-11 is blocked on this job for it.
- No index on `auth_sessions(user_id)` or `(expires_at)` is added: the table is small, and an index means a migration
  that escalates. Revisit if the table grows.
- `getUserForToken` is renamed `getSessionForToken` because it now returns `{ user, needsRenewal }`, not a User.
- `req.sessionId`, `role` in the select, optional auth and the `session_invalid` code stay out (P1-2 and P1-3).

## Alternatives considered

- Keep the cache plus a per-user Redis set of token hashes, deleted on revoke. Not chosen: a Redis outage during a
  revoke, or a lookup that is already in flight and re-caches, leaves a revoked or demoted session valid for up to
  15 min. It is also more code, and the plan says to read from the DB.
- Keep the cache plus a per-user generation counter in the key. Not chosen: same outage problem, and more code.
- Shorten the cache TTL to about 60 s. Not chosen: that is still not "immediately".
- Do the renewal in one SQL statement (a data-modifying CTE). Not chosen: the branch can't be unit tested without a DB.
- Run cleanup with Supabase `pg_cron` or a host cron. Not chosen: both need SQL or ops work against the live DB,
  which the factory never does.

## Open

None.
