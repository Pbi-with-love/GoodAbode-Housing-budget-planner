# 03: Admin routes, app wiring and OpenAPI
**Blocked by:** 02
**ACs:** AC1, AC9, AC10, AC11, AC12
**Files:**
- modify `backend/src/modules/amenities/amenities.routes.ts`
- modify `backend/src/modules/amenities/index.ts` (header comment only: no longer read-only)
- modify `backend/src/app.ts` (line `app.use(createAmenitiesRouter(amenitiesController));` only)
- modify `backend/src/openapi.ts` (Amenity endpoints section only)
- create `backend/tests/unit/amenities/amenities.routes.test.ts`
- modify `backend/tests/unit/amenities/amenities.openapi.test.ts`
**Done when:**
- [ ] POST/PATCH/DELETE answer 401 without auth and 403 `forbidden` for non-admins; GET stays public with its cache header
- [ ] OpenAPI documents the three operations with `bearer_auth`
- [ ] `git diff --name-only main` shows nothing under `backend/src/modules/{auth,user,housing}/`, `backend/src/middleware/`, `backend/migrations/`
- [ ] `npm run build` and `npx vitest run` pass in `backend/`

**Interfaces:**
- Consumes: controller `create`, `update`, `delete`, `list` (ticket 02); `requireRole` from `src/middleware/authenticate.ts` (do not modify it).
- Produces: `createAmenitiesRouter(controller: AmenitiesController, authenticate: <same parameter type as createCollectionsRouter's authenticate>): Router`.

Routes (order matters: auth before role):
- `GET /api/amenities` → `controller.list` (no middleware)
- `POST /api/amenities` → `authenticate, requireRole('admin'), controller.create`
- `PATCH /api/amenities/:id` → same chain, `controller.update`
- `DELETE /api/amenities/:id` → same chain, `controller.delete`

- [ ] **Step 1: Write failing tests.**
  - `amenities.routes.test.ts`: build `express()` with `express.json()`, the real router, `errorHandler` last. Stub `authenticate` that throws `AppError.unauthorized('x')` when there is no `Authorization` header, else sets `req.user = { id: 'u1', role: <header value after 'Bearer '> }`. Controller methods are `vi.fn((_req, res) => res.status(...).end())`.
    - `POST /api/amenities without a token → 401, controller.create not called`.
    - `POST /api/amenities as tenant → 403 { code: 'forbidden' }`; same for `PATCH /api/amenities/x` and `DELETE /api/amenities/x` as `landlord`.
    - `POST/PATCH/DELETE as admin reach the controller` (status from the stub, `req.params.id === 'x'` for PATCH/DELETE).
    - `GET /api/amenities without a token reaches controller.list`.
  - `amenities.openapi.test.ts`: `paths['/api/amenities'].post`, `paths['/api/amenities/{id}'].patch` and `.delete` are defined and each has a non-empty `security`; the existing GET assertion stays.

- [ ] **Step 2: Run** `npx vitest run tests/unit/amenities` → FAIL.

- [ ] **Step 3: Implement.**
  - Router as above. `app.ts`: pass the existing `authenticate` constant.
  - `openapi.ts`: register `AmenityInput` (`key` with the regex, `name`, `category` enum, `icon` nullable optional) and three paths after the GET block, `tags: ['Amenities']`, `security: [{ [bearerAuth.name]: [] }]`, `params: z.object({ id: z.string().uuid() })` for `{id}`. Responses: POST 201 `CatalogueAmenity`, 400, 401, 403, 409 (key or name taken); PATCH 200 `CatalogueAmenity`, 400 (validation or `key_immutable`), 401, 403, 404, 409 (name taken); DELETE 204, 401, 403, 404, 409 (in use). Error bodies use `ErrorSchema`. PATCH body schema has no `key`.

- [ ] **Step 4: Run** `npx vitest run` (whole suite, incl. existing GET tests) and `npm run build` → PASS. Run `git diff --name-only main` and check AC11.

- [ ] **Step 5: Commit** `feat: admin amenity routes and OpenAPI docs`
