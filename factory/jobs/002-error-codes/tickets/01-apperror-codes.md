# 01: AppError code + forbidden, error handler codes
**Blocked by:** none
**ACs:** AC1, AC2, AC3, AC4, AC5, AC6, AC8
**Files:**
- modify `backend/src/shared/errors.ts`
- modify `backend/src/middleware/error-handler.ts:22,27`
- create `backend/tests/unit/shared/errors.test.ts`
- create `backend/tests/unit/middleware/error-handler.test.ts`
- modify `backend/tests/integration/destination.routes.test.ts:61-63,69,78,87` (and add 2 cases)

**Done when:**
- [ ] Every AppError factory takes `(message: string, code = '<default>')` and `AppError.forbidden` exists (403).
- [ ] `toJSON()` returns `{ error, code }`.
- [ ] The handler's invalid-JSON and 500 bodies carry `invalid_json` / `internal_error`.
- [ ] No other file in `backend/src/` changed. In particular, the existing call sites and `app.ts` stay as they are.
- [ ] Inside `backend/`: `npm run build` and `npx vitest run` pass.

**Interfaces:**
- Produces: `AppError.code: string` (public readonly). Factories:
  `badRequest(message: string, code = 'bad_request')`, `unauthorized(message, code = 'unauthorized')`,
  `forbidden(message, code = 'forbidden')` → 403, `notFound(message, code = 'not_found')`,
  `conflict(message, code = 'conflict')`, `internal(message, code = 'internal_error')`.
  `toJSON(): { error: string; code: string }`.
- Keep the constructor private, with the signature `(message: string, statusCode: number, code: string)`, and keep the explicit-field style the class already uses.

### Steps
- [ ] **1. Failing unit tests**: `tests/unit/shared/errors.test.ts`
  - `it.each` over `[['badRequest',400,'bad_request'],['unauthorized',401,'unauthorized'],['forbidden',403,'forbidden'],['notFound',404,'not_found'],['conflict',409,'conflict'],['internal',500,'internal_error']]`:
    `const e = AppError[name]('m')` → `e.statusCode === status`, `e.code === code`, `e.toJSON()` toEqual `{ error: 'm', code }`, `e instanceof AppError`.
  - `AppError.notFound('Listing not found', 'listing_not_found').toJSON()` toEqual `{ error: 'Listing not found', code: 'listing_not_found' }`, and `statusCode` is still 404.
- [ ] **2. Failing handler tests**: `tests/unit/middleware/error-handler.test.ts`. Use the stub `res = { status: vi.fn().mockReturnThis(), json: vi.fn() }` and cast it to `Response`.
  - A plain `new Error('boom')` → `res.status` called with 500 and `res.json` with `{ error: 'Internal server error', code: 'internal_error' }`. Wrap the call in `vi.spyOn(console, 'error').mockImplementation(() => {})` and restore it afterwards.
  - `AppError.conflict('Taken', 'email_taken')` → 409 and `{ error: 'Taken', code: 'email_taken' }`.
- [ ] **3. Update and add integration assertions**: `tests/integration/destination.routes.test.ts`
  - line 61: add `code: 'bad_request'`; line 69: `code: 'not_found'`; line 78: `code: 'not_found'`; line 87: `code: 'bad_request'`.
  - new `it('returns a coded 400 for malformed JSON')`: `request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{bad')` → status 400, body toEqual `{ error: 'Invalid JSON', code: 'invalid_json' }`. `express.json()` runs before every router, so this request never reaches the DB.
  - new `it('returns a coded 404 for unknown routes')`: `GET /api/does-not-exist` → 404, body toEqual `{ error: 'Not found', code: 'not_found' }`.
- [ ] **4. Run** `npx vitest run tests/unit/shared/errors.test.ts tests/unit/middleware/error-handler.test.ts tests/integration/destination.routes.test.ts`. Expected: these fail (no `code`, no `forbidden`).
- [ ] **5. Implement** in `errors.ts` (Interfaces above). Then in `error-handler.ts`, add `code: 'invalid_json'` to line 22 and `code: 'internal_error'` to line 27. Change nothing else.
- [ ] **6. Run** `npm run build && npx vitest run` in `backend/`. Expected: all pass.
- [ ] **7. Commit**: `feat: add machine-readable code to error responses and AppError.forbidden`
