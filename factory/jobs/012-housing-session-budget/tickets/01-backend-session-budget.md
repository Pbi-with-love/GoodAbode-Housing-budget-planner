# 01: Backend — budget enrichment from req.user, optional auth on GET, openapi
**Blocked by:** none
**ACs:** AC1, AC2, AC3, AC4, AC5, AC6, AC7 (backend half), AC10, AC11 (backend)
**Files:**
- Modify: `backend/src/modules/housing/housing.controller.ts` (`enrichOptions`)
- Modify: `backend/src/modules/housing/housing.routes.ts`
- Modify: `backend/src/app.ts` (import + one const + router call)
- Modify: `backend/src/openapi.ts` (housing GET/POST/PUT registrations only)
- Modify: `backend/tests/unit/housing/housing.controller.test.ts`
- Create: `backend/tests/unit/housing/housing.routes.test.ts`
- Modify: `backend/tests/unit/openapi/openapi.test.ts`
**Done when:**
- [ ] AC1–AC6 tests exist, were seen failing, now pass
- [ ] `rg -n "user_id" backend/src/modules/housing` and `rg -n "budget enrichment" backend/src/openapi.ts` print nothing
- [ ] `npm run build` and `npx vitest run` pass in `backend/`

Read the worktree versions first (`housing.controller.ts`, `housing.model.ts`, `authenticate.ts`,
`favorites.controller.ts`, `openapi.ts`, `tests/unit/openapi/openapi.test.ts`): main has `budget_status` and
`createOptionalAuthMiddleware`, this repo's index does not.

**Interfaces:**
- Consumes: `createOptionalAuthMiddleware(authService: AuthService)` and `createAuthMiddleware` from
  `backend/src/middleware/authenticate.ts` (job 009); `errorHandler`; `AppError.unauthorized(msg, 'session_invalid')`.
- Produces: `createHousingRouter(controller: HousingController, authenticate: ReturnType<typeof createAuthMiddleware>, optionalAuth: ReturnType<typeof createOptionalAuthMiddleware>): Router`.

### Task 1: Controller reads the session user
- [ ] **Step 1: Failing tests** in `housing.controller.test.ts` (fixture total = 850+60+20 = 930):
  - `uses the session user's budget`: `req = { query: {}, user: { id: 'u1', … } }`, `amountFor` → 1000 ⇒
    `amountFor` called once with `'u1'`, `options[0].budget_status === 'within'`, `remaining === 70`; with 900 ⇒
    `'over'`, `over_by === 30`.
  - `ignores ?user_id for anonymous requests`: `query: { user_id: '11111111-1111-4111-8111-111111111111' }`, no user ⇒
    `amountFor` not called, `budget_status === 'no_budget'`, `'remaining' in o` and `'over_by' in o` false.
  - `does not validate a leftover user_id`: `query: { user_id: 'not-a-uuid' }` ⇒ resolves, `res.status` called with 200.
  - `create/update use the writer's budget`: `service.create`/`update` resolve `makeOption()`, `req.user.id = 'u1'` ⇒
    `amountFor` called with `'u1'`.
- [ ] **Step 2:** `npx vitest run tests/unit/housing/housing.controller.test.ts` → the new tests FAIL (`amountFor` not
  called / called with query id; `not-a-uuid` → 400).
- [ ] **Step 3:** In `enrichOptions` replace the `optionalUuidQuery(req.query.user_id, …)` line with the user id from
  `req.user` (typed the way main's favorites controller reads it). Drop the now-unused import.
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5:** `git commit -m "feat: housing budget enrichment from the session user"`

### Task 2: Optional auth on GET + wiring
- [ ] **Step 1: Failing test** `housing.routes.test.ts`: app = `express()` + `express.json()` +
  `createHousingRouter(new HousingController(stubService, stubBudget, new DestinationService()), createAuthMiddleware(stubAuth), createOptionalAuthMiddleware(stubAuth))` + `errorHandler`.
  `stubAuth.authenticate`: `'good'` → `{ id: 'u1', name, email, role: 'tenant', created_at }`, anything else → reject
  `AppError.unauthorized('Session was not found or has expired.', 'session_invalid')`.
  - no header → 200, `stubAuth.authenticate` not called, `body.options[0].budget_status === 'no_budget'`
  - `Bearer bad` → 401, `body.code === 'session_invalid'`
  - `Bearer good` → 200, `stubBudget.amountFor` called with `'u1'`
  - `?user_id=22222222-2222-4222-8222-222222222222`, no header → 200, `amountFor` not called
- [ ] **Step 2:** run it → FAIL (`Bearer bad` returns 200; `Bearer good` doesn't call `amountFor`).
- [ ] **Step 3:** Add the `optionalAuth` param and put it before `controller.getHousingOption`. In `app.ts`:
  `const optionalAuth = createOptionalAuthMiddleware(authService);` next to `authenticate`, pass it to
  `createHousingRouter`.
- [ ] **Step 4:** run → PASS; `npm run build` exit 0.
- [ ] **Step 5:** `git commit -m "feat: optional session auth on GET /api/housing-option"`

### Task 3: OpenAPI
- [ ] **Step 1: Failing test** in `openapi.test.ts`: for `get`, `post`, `put` of
  `openApiDocument.paths['/api/housing-option']`, `(op.parameters ?? []).some(p => p.name === 'user_id')` is false;
  `get.security` deep-equals `[{ bearer_auth: [] }, {}]`; `get.responses['401']` defined.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** Remove the `user_id` lines (POST/PUT: remove the whole `query` object). GET: add
  `security: [{ [bearerAuth.name]: [] }, {}]` and `401: { description: 'Session token invalid or expired', content: { 'application/json': { schema: ErrorSchema } } }`.
  Touch nothing outside the housing section.
- [ ] **Step 4:** `npx vitest run` and `npm run build` → all pass; AC7 backend `rg` commands print nothing; AC10
  `git diff --name-only main...HEAD` shows no amenities/middleware/auth/migrations path.
- [ ] **Step 5:** `git commit -m "docs: drop user_id from housing openapi, document optional bearer auth"`
