# Admin: change a user's role (P2-11)

## Problem
Only an admin may grant roles (API-PLAN-02 §4, line 59 and permissions table line 70), but no endpoint exists. The only
way today is SQL on the live database. `PATCH /api/admin/users/{id}/role` is planned (§4 endpoint table line 104).

## Proposed behaviour
For admins (API-PLAN-02 §4 "Users and permissions", §1 error shape and status codes, §3 item 4 "End"):

- **Route** in `backend/src/modules/auth/auth.routes.ts`:
  `router.patch('/api/admin/users/:id/role', authenticate, requireRole('admin'), controller.changeRole)`.
  `requireRole` is imported from `../../middleware/authenticate.js`. No `app.ts` change.
- **Auth.** No token → 401 `unauthorized`. Bad token → 401 `session_invalid`. Tenant or landlord → 403 `forbidden`.
  These come from the existing middlewares, unchanged.
- **Controller** `AuthController.changeRole`: calls `authService.changeRole(req.user.id, req.params.id, req.body)`,
  then responds 200 with the returned `User`.
- **Service** `AuthService.changeRole(actorId: string, targetId: string, body: unknown): Promise<User>`, in this order:
  1. `targetId` is not a UUID (`z.string().uuid()`) → 404 `user_not_found` `User was not found.`, with no DB call.
  2. `ChangeRoleSchema.safeParse(body)` fails → 400 `bad_request` with the first Zod message. `role` missing or not in
     `tenant|landlord|admin` → `Role must be tenant, landlord or admin.`.
  3. `targetId === actorId` → 403 `cannot_change_own_role` `You cannot change your own role.`, with no DB call.
  4. `userRepo.updateRole(targetId, role)` returns `undefined` → 404 `user_not_found`, and no sessions are touched.
  5. `await this.revokeAllSessions(targetId)` ends every session of the target user. Then return the updated user.
  Setting the same role again still updates and ends the sessions. Only the target's sessions end, never the admin's.
- **Schema** in `auth.schema.ts`:
  `ChangeRoleSchema = z.object({ role: z.enum(['tenant','landlord','admin'], { message: 'Role must be tenant, landlord or admin.' }) })`.
  Unknown keys are stripped.
- **Repository** `UserRepository.updateRole(userId: string, role: Role): Promise<User | undefined>`:
  `UPDATE users SET role = ${role}, updated_at = NOW() WHERE id = ${userId} RETURNING id, name, email, role, phone, NULL AS avatar_url, created_at`.
- **Effect.** The target's next request with an old token gets 401 `session_invalid`, because `authenticate` reads the
  DB on every request (job 004). Their next login carries the new role.
- **OpenAPI** (`backend/src/openapi.ts`): add a new `// ─── Admin endpoints` section right after the Account section.
  It holds one `registerPath`: method `patch`, path `/api/admin/users/{id}/role`, tag `Admin`, security `bearerAuth`,
  params `{ id: uuid }`, body `{ role: enum }`. Responses are 200 `UserSchema` and 400/401/403/404 `ErrorSchema`, each
  written inline. The 403 description names `forbidden` and `cannot_change_own_role`. Don't touch any other section.

The builder must read the real worktree files first (`auth.service.ts`, `auth.controller.ts`, `auth.routes.ts`,
`auth.schema.ts`, `user.repository.ts`, `user.model.ts`, `middleware/authenticate.ts`, `openapi.ts` and the tests under
`tests/unit/auth`, `tests/unit/user`). The planner read them from a worktree of main, not from main itself.

## Out of scope
- Frontend admin UI or any frontend change.
- Listing or searching users (`GET /api/admin/users`), account locks, `GET /api/users/{id}` (P2-9).
- A "last admin" count check, audit log, or notifying the user.
- `app.ts`, and the amenities and housing modules (jobs 011 and 012 run in parallel). Any `openapi.ts` section other
  than the new Admin section. Shared openapi test files. Migrations or any SQL against the database.
- Moving `isPostgresError` or other auth helpers to `shared/`.

## Acceptance criteria
- [ ] AC1: `ChangeRoleSchema`: `{ role: 'admin' }`, `{ role: 'landlord' }` and `{ role: 'tenant' }` pass, and
  `{ role: 'admin', x: 1 }` parses to `{ role: 'admin' }`. `{}`, `{ role: 'owner' }`, `{ role: null }` and
  `{ role: 1 }` are rejected with `Role must be tenant, landlord or admin.` (unit test, `auth.schema.test.ts`).
- [ ] AC2: `UserRepository.updateRole('u1', 'landlord')` issues one query. Its text contains
  `UPDATE users SET role = ?, updated_at = NOW() WHERE id = ?` and
  `RETURNING id, name, email, role, phone, NULL AS avatar_url, created_at`, its values are `['landlord', 'u1']`, and it
  returns the first row. With no rows it returns `undefined` (unit test, `user.repository.test.ts`).
- [ ] AC3: `AuthService.changeRole(adminId, targetId, { role: 'landlord' })` calls `userRepo.updateRole(targetId,
  'landlord')` once and `authRepo.deleteUserSessions(targetId)` once, after the update. It returns the repository user
  (unit test).
- [ ] AC4: `changeRole` with a non-UUID `targetId` (e.g. `'abc'`) → 404 `AppError` with code `user_not_found`. When
  `updateRole` resolves `undefined` → 404 `user_not_found`. In both cases `deleteUserSessions` is not called. In the
  first case `updateRole` is not called either (unit test).
- [ ] AC5: `changeRole` with body `{ role: 'owner' }` → 400 `bad_request` `Role must be tenant, landlord or admin.`.
  With `targetId === actorId` (and a valid body) → 403, code `cannot_change_own_role`, message
  `You cannot change your own role.`. In both cases neither repository method is called (unit test).
- [ ] AC6: Route test (supertest, `tests/unit/auth/admin-role.routes.test.ts`). Build `createAuthRouter(controller,
  authenticateStub)` on an express app with `errorHandler`. `PATCH /api/admin/users/x/role`:
  - with no token → 401, and `changeRole` is not called;
  - as `tenant` and as `landlord` → 403 `forbidden`, and `changeRole` is not called;
  - as `admin` → `changeRole` is called once, with `req.params.id === 'x'`.
- [ ] AC7: Controller test (in the AC6 file). `AuthController.changeRole` with `req.user.id = 'admin1'`,
  `req.params.id = 't1'` and `req.body = { role: 'admin' }` calls `authService.changeRole('admin1', 't1', { role: 'admin' })`.
  It then responds 200 with the returned user.
- [ ] AC8: The generated `openApiDocument.paths['/api/admin/users/{id}/role'].patch` exists, with tag `Admin` and
  responses `200`, `400`, `401`, `403` and `404` (unit test, new file `tests/unit/auth/admin-role.openapi.test.ts`).
- [ ] AC9: Scope guard, run from the repo root.
  `git diff --name-only main...HEAD -- backend/src/app.ts backend/src/modules/amenities backend/src/modules/housing backend/src/middleware backend/migrations frontend`
  prints nothing. Reviewer check: the `openapi.ts` diff only adds the Admin section.
- [ ] AC10: In `backend/`, `npm run build` and `npx vitest run` pass.

## Risks
- Two admins demoting each other at the same moment can leave zero admins. Both requests pass `requireRole` before
  either update lands. This is accepted at the current scale.
- If ending the sessions fails after the role update, the request returns 500 but the new role is already live (it is
  read on every request). A retry is idempotent.
- The 011 and 012 jobs also edit `openapi.ts` in their own sections. Expect a textual merge conflict in that file at
  most; the semantics don't clash.
- The role column comes from migration 0003. It must be applied before deploy, as for jobs 007 and 010.

## Test plan
- `backend/tests/unit/auth/auth.schema.test.ts`: add a `ChangeRoleSchema` block (AC1).
- `backend/tests/unit/user/user.repository.test.ts`: add `updateRole` tests using the existing `fakeSql`, `text` and
  `values` helpers (AC2).
- `backend/tests/unit/auth/auth.service.test.ts`: add `updateRole` to the `userRepo` mock, and add a
  `changeRole()` describe block (AC3–AC5). Use valid UUIDs for the actor and the target.
- New `backend/tests/unit/auth/admin-role.routes.test.ts`, using supertest. Stub `authenticate` to set
  `req.user = { id, role }` from the bearer value, and use the real `requireRole` and `errorHandler`. Covers AC6 and
  AC7.
- New `backend/tests/unit/auth/admin-role.openapi.test.ts` (AC8). It is a separate file so it doesn't conflict with
  the shared openapi tests.
- Commands, run inside `backend/`: `npm ci` (fresh worktree), then `npx vitest run` and `npm run build`. From the
  repo root: the AC9 `git diff` command.

Skills: superpowers:brainstorming ✅ · superpowers:writing-plans ✅
