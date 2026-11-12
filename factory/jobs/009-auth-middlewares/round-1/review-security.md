VERDICT: PASS

CodeGraph: unavailable (used Grep/Read).

## Required
None.

## Checked
- Optional auth fails closed: no header -> anonymous; any present header that is not `Bearer <non-empty>` (Basic, `bearer x` lowercase, `Bearer ` empty, empty-string header is treated as absent) -> 401 `session_invalid`. Invalid/expired token -> `authenticate` throws 401, never `next()` anonymously. Express 5 forwards the async throw to the error handler.
- Header edge cases: Node keeps only the first `Authorization` header, so there is no multi-header smuggling. `Bearer  x` (two spaces) gives token ` x`, which is hashed and not found -> 401. Lowercase scheme is rejected, which is the safe direction.
- `requireRole`: reads only `req.user` (set from the DB session in `authenticate`, never from query or body). A missing user -> 401. A role not in the list -> 403. No path calls `next()` without a user. Role is the live DB role: `authenticate` no longer has a Redis cache, so there is no stale role, revoked session or locked-account window.
- `requireAuth` behaviour: still 401 with the same message when there is no header. Only change: a malformed or unknown token now returns code `session_invalid` instead of `unauthorized` (same status and message). I found no code in frontend/src, backend/src or tests that matches on `unauthorized`. Low risk.
- No new dependencies, no SQL, no secrets, no frontend changes. `createOptionalAuthMiddleware` and `requireRole` are not yet wired to any route, so there is no new exposure.

## Optional
1. `authenticate.ts` (new `requireRole`): `roles.includes` trusts the TypeScript type only. A route built with an unexpected string just yields 403, so fail-closed is fine.
2. When the optional middleware is wired later, check that handlers do not treat `req.user === undefined` as "admin-like" for drafts; the spec §4 says another user's draft must return 404.

Skills: none (independent review)
