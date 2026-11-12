# Auth middlewares: optional auth, requireAuth, requireRole

## Problem
There is one auth middleware, `createAuthMiddleware` (`backend/src/middleware/authenticate.ts`). It returns 401 when
no token is sent, so "anonymous allowed" endpoints can't use it (repo.md known mismatch). A bad or expired token gets
the generic `code: 'unauthorized'` instead of `session_invalid` (§3). There is no role check, so landlord/admin-only
routes (P1-5, P2-11) have nothing to use.

## Proposed behaviour
For every API client (API-PLAN-02 §3 item 2, §4 "Middlewares", §1 error shape and status codes):

- **`session_invalid` code.** `AuthService.authenticate(token)` throws
  `AppError.unauthorized('Session was not found or has expired.', 'session_invalid')` when the session lookup returns
  nothing. Message unchanged.
- **Optional auth.** New `createOptionalAuthMiddleware(authService: AuthService)` in `authenticate.ts`, returning an
  async Express middleware:
  - `Authorization` header absent or `''` → `next()` with `req.user` unset (anonymous).
  - Header present but not `Bearer <non-empty token>` (e.g. `Basic abc`, `Bearer `) →
    401 `{ error: 'Session was not found or has expired.', code: 'session_invalid' }`.
  - Otherwise `req.user = await authService.authenticate(token)` then `next()`. A rejected token propagates the
    service's 401 `session_invalid`.
- **requireAuth = `createAuthMiddleware`** (name and signature unchanged; `authenticate` in `app.ts` is the requireAuth
  instance). No token (header absent or `''`) → 401 `{ error: 'Session was not found or has expired.', code:
  'unauthorized' }`. Anything else behaves exactly like optional auth. Implement it by delegating to the optional
  middleware so header parsing exists once.
- **`requireRole(...roles: User['role'][])`** in `authenticate.ts`: synchronous middleware for use after requireAuth.
  `req.user` missing → 401 `code: 'unauthorized'` (same message as above). `req.user.role` not in `roles` →
  403 `{ error: 'You do not have permission to do this.', code: 'forbidden' }` via `AppError.forbidden`. Otherwise `next()`.
- Errors are thrown (Express 5 forwards them), matching the existing middleware.

No router, `app.ts`, `openapi.ts` or frontend change. The builder must read the real worktree files first
(`authenticate.ts`, `auth.service.ts`, `errors.ts`, `user.model.ts`, `tests/unit/auth/auth.service.test.ts`); main
differs from older checkouts (jobs 002, 004, 007).

## Out of scope
- Using optional auth on housing endpoints and removing `?user_id` (P1-4).
- `requireListingOwner` and locking v1 write endpoints (P1-5). Admin endpoints (P2-11).
- Wiring the new middlewares into any route or `app.ts`; the amenities module (job 008).
- `req.sessionId`. Renaming `createAuthMiddleware` or the `authenticate` variable. Case-insensitive `bearer`.
- Frontend reading `code`.

## Acceptance criteria
- [ ] AC1: `AuthService.authenticate` with a token whose lookup returns `null` rejects with an `AppError` with
  `statusCode` 401, `code` `'session_invalid'`, message `Session was not found or has expired.` (unit test).
- [ ] AC2: Optional auth with no `Authorization` header, and with `Authorization: ''`, calls `next()` once with no
  argument, leaves `req.user` undefined and does not call `authService.authenticate` (unit test).
- [ ] AC3: Optional auth with `Bearer good` sets `req.user` to the user returned by `authenticate('good')` and calls
  `next()` once (unit test).
- [ ] AC4: Optional auth with `Basic abc` or `Bearer ` rejects with 401 `code: 'session_invalid'`, doesn't call
  `authenticate` or `next` (unit test). With `Bearer bad` where `authenticate` rejects with the AC1 error, the
  middleware rejects with that same error and doesn't call `next` (unit test).
- [ ] AC5: requireAuth (`createAuthMiddleware`) with no header, and with `''`, rejects with 401 `code: 'unauthorized'`
  and message `Session was not found or has expired.`; `next` not called (unit test).
- [ ] AC6: requireAuth with `Bearer good` sets `req.user` and calls `next()` once; with `Basic abc` or `Bearer `
  rejects with 401 `code: 'session_invalid'` (unit test).
- [ ] AC7: `requireRole('landlord', 'admin')` calls `next()` for `req.user.role` `landlord` and `admin`; throws a 403
  `AppError` with `code: 'forbidden'` and message `You do not have permission to do this.` for `tenant`; throws 401
  `code: 'unauthorized'` when `req.user` is undefined; `next` not called on either throw (unit test).
- [ ] AC8: Scope guard, from the repo root. `rg -n '\bcreateOptionalAuthMiddleware\b|\brequireRole\b'
  backend/src/app.ts backend/src/modules` prints nothing (nothing wired in this job). And
  `git diff --name-only main...HEAD -- backend/src/app.ts backend/src/modules backend/src/openapi.ts frontend ':(exclude)backend/src/modules/auth/auth.service.ts'`
  prints nothing (three-dot diff, so job 008 merging into main doesn't show up; `auth.service.ts` is the one allowed
  module change, for AC1).
- [ ] AC9: In `backend/`, `npm run build` and `npx vitest run` pass.

## Risks
- Clients that sent a malformed `Authorization` header to a protected route still get 401, but now with
  `code: 'session_invalid'`. The frontend only reads `error`, and only sends the header with a real session
  (`frontend/src/services/authService.ts:55`).
- Every 401 from a bad token now carries `session_invalid`; any test on main asserting `code: 'unauthorized'` for an
  invalid token must be updated (none known in this checkout).

## Test plan
- Change `backend/tests/unit/auth/auth.service.test.ts`: the "invalid token" test also asserts `err.code` is
  `'session_invalid'` (AC1).
- Add `backend/tests/unit/middleware/authenticate.test.ts`: stub `req` (`{ headers: {} } as Request`), `res` as
  `{} as Response`, `next = vi.fn()`, `authService = { authenticate: vi.fn() } as unknown as AuthService`.
  Covers AC2–AC7.
- Commands, inside `backend/` (run `npm ci` first in a fresh worktree): `npx vitest run` and `npm run build`.
  From the repo root: the two AC8 commands.

Skills: superpowers:brainstorming ✅ · superpowers:writing-plans ✅
