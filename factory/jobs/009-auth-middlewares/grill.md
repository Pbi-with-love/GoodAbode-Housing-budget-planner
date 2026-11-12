# Grill: 009 auth middlewares (P1-3)

CodeGraph: unavailable (MCP server failed to connect). Local checkout is older than main; main facts come from the
orchestrator prompt and the specs of jobs 002, 004 and 007.

## Settled
- Q: What does optional auth do with no token? → Continue anonymously, `req.user` unset. → API-PLAN-02 §3 item 2.
- Q: Invalid or expired token? → `401 { error, code: 'session_invalid' }`. → §3 item 2; §1 error shape `{ error, code }`.
- Q: requireAuth with no token: `session_invalid` or the default? → Default `code: 'unauthorized'`. §1 says 401 means
  "not logged in"; `session_invalid` is for a token that was sent and is bad (§3). → §1, §3.
- Q: Where does `session_invalid` come from? → `AuthService.authenticate` throws
  `AppError.unauthorized('Session was not found or has expired.', 'session_invalid')`. One source, so optional auth,
  requireAuth and any other caller all get it. → job 002 (factories take an optional `code`), job 004 (service throws 401).
- Q: Relation of existing `authenticate` to `requireAuth`? → `createAuthMiddleware` stays the requireAuth factory, same
  name and signature; `authenticate` in `app.ts` is the requireAuth instance. No rename, no alias, no router or app.ts
  change. → orchestrator: "changing every router is NOT required"; job 008 edits app.ts in parallel.
- Q: requireRole when the role doesn't match? → `403 { code: 'forbidden' }` via `AppError.forbidden`. → §1 ("403 logged
  in, not allowed"), job 002.
- Q: Does the frontend ever send an Authorization header when logged out? → No. `authenticatedFetch`
  (`frontend/src/services/authService.ts:55`) is only called with a session. So treating a malformed header as 401
  won't break anonymous pages.
- Q: Where are the middlewares used in this job? → Nowhere. Optional auth on housing is P1-4, role checks on routes are
  P1-5 / P2-11. → orchestrator scope.

## Assumed
- A1: Header absent or empty string = no token. A header that is present but not `Bearer <non-empty>` (e.g. `Basic x`,
  `Bearer `) is an invalid token → 401 `session_invalid` in both optional auth and requireAuth. Today requireAuth returns
  401 for these with the same message; only the code is new.
- A2: The `Bearer ` prefix stays case-sensitive, as today.
- A3: Messages stay as today: `Session was not found or has expired.` for every 401 (frontend shows `error` text only).
  403 message: `You do not have permission to do this.`
- A4: `requireRole(...roles: User['role'][])` is a plain synchronous middleware (no authService). It runs after
  requireAuth; if `req.user` is missing anyway it returns 401 `unauthorized` instead of crashing.
- A5: Optional auth factory is named `createOptionalAuthMiddleware(authService)`, in `authenticate.ts` next to
  `createAuthMiddleware`. requireAuth is built on it (missing token → 401, otherwise delegate) so header parsing exists once.
- A6: `req.sessionId` (§3 item 2) is not added; nothing reads it yet (job 004 also left it out).
- A7: Unit tests only (stub req/next, mocked authService). No supertest route test: no route uses the new middlewares yet.

## Alternatives considered
- Rename `createAuthMiddleware` → `createRequireAuth` everywhere: touches 6 routers + app.ts (conflicts with job 008) for a name. No.
- Add an alias `createRequireAuth = createAuthMiddleware`: unused code. No.
- Throw `session_invalid` in the middleware instead of the service: other callers of `authenticate` would get the
  generic code. No.
- Malformed header → anonymous in optional auth: hides client bugs and lets a broken header silently drop the user's
  budget data. No.
- requireRole that also authenticates (takes authService): duplicates requireAuth; plan lists them as separate. No.
- `requireRole` with a non-empty tuple type `[Role, ...Role[]]`: extra type for a misuse nobody makes. No.

## Open
None.
