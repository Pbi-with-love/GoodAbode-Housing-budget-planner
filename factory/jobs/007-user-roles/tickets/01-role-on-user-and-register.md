# 01: Role on User, register and login
**Blocked by:** none
**ACs:** AC1, AC2, AC3, AC4, AC7
**Files:** modify `backend/src/modules/user/user.model.ts`, `user.repository.ts`, `backend/src/modules/auth/auth.schema.ts`, `auth.service.ts`, `auth.controller.ts`; modify `backend/tests/unit/auth/auth.service.test.ts`; create `backend/tests/unit/user/user.repository.test.ts`
**Done when:**
- [ ] Read the real worktree files first (main differs from older checkouts: no Redis, `getSessionForToken`).
- [ ] `user.model.ts`: `export type Role = 'tenant' | 'landlord' | 'admin'`; `User.role: Role`.
- [ ] `auth.schema.ts`: `RegisterInputSchema` gains `role: z.enum(['tenant','landlord'], { message: 'Role must be tenant or landlord.' }).optional()`; check the repo's Zod version for the right message option (`errorMap` / `message` / `error`). `null`, `''`, `5`, `'admin'`, `'Landlord'` all fail with that message.
- [ ] `auth.service.ts`: `register(name, email, password, role?)` passes `parsed.data.role ?? 'tenant'` to `createUser`. `login` builds `user` with `role` from credentials.
- [ ] `auth.controller.ts`: `register` passes `body?.role`.
- [ ] `user.repository.ts`: `createUser(name, email, passwordHash, role)` inserts `role`; `createUser`, `getUserCredentials`, `updateName` list `role` between `email` and `created_at`.
- [ ] No `'admin'` string in `auth.schema.ts` or `auth.service.ts`.
- [ ] Tests written first (TDD): AC1 (landlord, default, tenant), AC2 (the five bad values, `createUser` not called), AC3 (SQL text and values in the repository test), AC4 (login returns role). Existing tests updated for the new `role` fixture field and `createUser` arity.
- [ ] `npx vitest run` passes in `backend/`.

## Steps
1. Write the failing tests above (service tests with mocked repos; repository test with `sql = vi.fn()`, assert `mock.calls[0][0].join('?').replace(/\s+/g, ' ')` and `mock.calls[0].slice(1)`).
2. Run `npx vitest run`; expect failures.
3. Make the changes listed in Done when. Keep the 23505 conflict handling and the existing error messages unchanged.
4. Run `npx vitest run`; then commit `feat: accept tenant or landlord role on register`.
