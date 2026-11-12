# 02: requireRole(...roles)
**Blocked by:** 01 (same source and test file)
**ACs:** AC7, AC8, AC9
**Files:**
- Modify: `backend/src/middleware/authenticate.ts`
- Modify: `backend/tests/unit/middleware/authenticate.test.ts`
**Done when:**
- [ ] AC7 tests pass; `npx vitest run` and `npm run build` pass in `backend/`.
- [ ] Both AC8 commands print nothing (requireRole not used in any route or `app.ts`).

**Interfaces:**
- Consumes: `AppError.forbidden(message, code?)`, `AppError.unauthorized` (job 002); `User['role']`
  (`'tenant' | 'landlord' | 'admin'`, job 007); `AuthenticatedRequest`.
- Produces: `export function requireRole(...roles: User['role'][]): (req: Request, res: Response, next: NextFunction) => void`.

- [ ] **Step 1: Failing tests.** In `authenticate.test.ts`, `describe('requireRole')` with
  `const mw = requireRole('landlord', 'admin')`:
  - `it.each(['landlord', 'admin'])('passes role %s')`: `req.user = { ...user, role }`; `mw(req, res, next)`;
    `next` called once with no args.
  - `it('forbids a tenant')`: `expect(() => mw(...)).toThrow(...)` capturing the error →
    `toMatchObject({ statusCode: 403, code: 'forbidden', message: 'You do not have permission to do this.' })`;
    `next` not called.
  - `it('returns 401 without req.user')`: throws `toMatchObject({ statusCode: 401, code: 'unauthorized' })`;
    `next` not called.

- [ ] **Step 2: Run, expect FAIL.** `cd backend && npx vitest run tests/unit/middleware` → `requireRole` not exported.

- [ ] **Step 3: Implement** `requireRole` in `authenticate.ts`: read `(req as Partial<AuthenticatedRequest>).user`;
  missing → throw `AppError.unauthorized('Session was not found or has expired.')`; role not in `roles` → throw
  `AppError.forbidden('You do not have permission to do this.')`; else `next()`. Synchronous (Express 5 forwards sync throws).

- [ ] **Step 4: Run, expect PASS.** `cd backend && npx vitest run && npm run build`; from the repo root the two AC8
  commands print nothing.

- [ ] **Step 5: Commit.** `git add backend/src/middleware/authenticate.ts backend/tests/unit/middleware/authenticate.test.ts && git commit -m "feat: requireRole middleware"`
