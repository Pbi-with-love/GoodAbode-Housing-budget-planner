# 01: session_invalid code, optional auth, requireAuth on top of it
**Blocked by:** none
**ACs:** AC1, AC2, AC3, AC4, AC5, AC6, AC8, AC9
**Files:**
- Modify: `backend/src/modules/auth/auth.service.ts` (the `throw AppError.unauthorized(...)` in `authenticate`)
- Modify: `backend/src/middleware/authenticate.ts`
- Modify: `backend/tests/unit/auth/auth.service.test.ts` (the "throws 401 AppError when token is invalid" test)
- Create: `backend/tests/unit/middleware/authenticate.test.ts`
**Done when:**
- [ ] AC1–AC6 tests pass; `npx vitest run` and `npm run build` pass in `backend/`.
- [ ] Both AC8 commands print nothing.
- [ ] `createAuthMiddleware` keeps its name, its single `authService` parameter and its return shape; no router or
  `app.ts` edit.

Read the worktree versions of `authenticate.ts`, `auth.service.ts`, `errors.ts` and `auth.service.test.ts` first:
main differs from older checkouts (jobs 002, 004, 007; repo mock may be `getSessionForToken`, not `getUserForToken`).

**Interfaces:**
- Consumes: `AppError.unauthorized(message, code?)` (job 002), `AuthService.authenticate(token): Promise<User>`.
- Produces: `export function createOptionalAuthMiddleware(authService: AuthService): (req: Request, res: Response, next: NextFunction) => Promise<void>`;
  `createAuthMiddleware` unchanged in signature. Message constant shared by both: `'Session was not found or has expired.'`.

- [ ] **Step 1: Failing service test (AC1).** In the existing invalid-token test, add
  `expect(err.code).toBe('session_invalid');`.

- [ ] **Step 2: Failing middleware tests.** New file `backend/tests/unit/middleware/authenticate.test.ts`. Helpers:
  `const req = (authorization?: string) => ({ headers: authorization === undefined ? {} : { authorization } }) as Request;`
  `authService = { authenticate: vi.fn() } as unknown as AuthService`, `next = vi.fn()`, `res = {} as Response`,
  `user` fixture with `role: 'tenant'`. Tests:
  - `describe('createOptionalAuthMiddleware')`
    - `it('continues anonymously without a header')` and `it('continues anonymously with an empty header')`:
      resolves; `next` called once with no args; `(r as any).user` undefined; `authenticate` not called (AC2).
    - `it('sets req.user for a valid bearer token')`: `authenticate` resolves `user`; called with `'good'`;
      `r.user` toBe `user`; `next` once (AC3).
    - `it.each(['Basic abc', 'Bearer '])('rejects malformed header %s')`: rejects
      `toMatchObject({ statusCode: 401, code: 'session_invalid' })`; `authenticate` and `next` not called (AC4).
    - `it('propagates the session_invalid error from authenticate')`: `authenticate` rejects with
      `AppError.unauthorized('Session was not found or has expired.', 'session_invalid')`; middleware rejects with
      that same object (`toBe`); `next` not called (AC4).
  - `describe('createAuthMiddleware (requireAuth)')`
    - `it.each([undefined, ''])('rejects missing token %s')`: rejects `toMatchObject({ statusCode: 401, code:
      'unauthorized', message: 'Session was not found or has expired.' })`; `next` not called (AC5).
    - `it('sets req.user for a valid bearer token')` (AC6).
    - `it.each(['Basic abc', 'Bearer '])('rejects malformed header %s')` → 401 `session_invalid` (AC6).

- [ ] **Step 3: Run, expect FAIL.** `cd backend && npx vitest run tests/unit/middleware tests/unit/auth/auth.service.test.ts`
  → fails (`createOptionalAuthMiddleware` not exported; code is `unauthorized`).

- [ ] **Step 4: Implement.**
  - `auth.service.ts`: pass `'session_invalid'` as the second argument to the `AppError.unauthorized` in `authenticate`.
  - `authenticate.ts`: add `createOptionalAuthMiddleware` per spec (absent or `''` header → `next()`; not
    `Bearer <non-empty>` → throw 401 `session_invalid`; else set `req.user` and `next()`). Rewrite
    `createAuthMiddleware` to throw 401 (default code) when the header is absent or `''`, otherwise
    `return optional(req, res, next)` on an instance it creates once from the same `authService`.

- [ ] **Step 5: Run, expect PASS.** `cd backend && npx vitest run && npm run build`; then from the repo root the two
  AC8 commands print nothing.

- [ ] **Step 6: Commit.** `git add backend/src/middleware/authenticate.ts backend/src/modules/auth/auth.service.ts backend/tests/unit/middleware/authenticate.test.ts backend/tests/unit/auth/auth.service.test.ts && git commit -m "feat: optional auth middleware and session_invalid code"`
