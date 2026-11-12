# User roles on register and session

## Problem
Users have no role in the API. The DB column `users.role` exists on main (migration `0003_user_roles_listing_lifecycle.sql`, `tenant | landlord | admin`, default `tenant`), but `User`, register, login and `GET /api/session` ignore it. Later jobs (requireRole, listings) need the role on `req.user`.

## Proposed behaviour
API-PLAN-02 §4 "Users and permissions" and §3 item 2.
- `User` gains `role: 'tenant' | 'landlord' | 'admin'`.
- `POST /api/auth/register` accepts an optional `role`. Allowed values: `tenant`, `landlord`. Missing -> `tenant`. Anything else, including `admin`, -> 400 `Role must be tenant or landlord.` and no user is created. The role is stored on insert.
- Every query that returns a `User` selects `role`: create user, credentials (login), update name, and the session lookup `getSessionForToken` (job 004; `needsRenewal` stays off `user`).
- `login` returns `user.role`; `GET /api/session` returns `role` (it returns `req.user`, loaded from the DB on each request, so a role change shows on the next request).
- `openapi.ts`: `User` schema gets `role` (enum of three); the register body gets an optional `role` enum of `tenant | landlord`.

The builder must read the real worktree auth files first: `auth.service.ts`, `auth.repository.ts`, `auth.controller.ts`, `auth.schema.ts` on `main` differ from older checkouts (job 004: no Redis, `getSessionForToken`, `revokeAllSessions`, session cleanup).

## Out of scope
- `requireRole` and optional-auth middleware (P1-3). Phone and avatar in `User`/session and `PATCH /api/account` (P2-10). Admin role endpoint (P2-11). Tenant-to-landlord self-upgrade (§9). Frontend register UI and types. Any migration or SQL run against a database.

## Acceptance criteria
- [ ] AC1: `register` with `role: 'landlord'` calls `createUser` with role `landlord`; with no role it passes `tenant`; with explicit `'tenant'` passes `tenant` (unit test).
- [ ] AC2: `register` with role `'admin'`, `''`, `null`, `5` or `'Landlord'` throws a 400 `AppError` with message `Role must be tenant or landlord.`; `createUser` is not called (unit test).
- [ ] AC3: `UserRepository.createUser` SQL inserts `role` and returns it; `getUserCredentials` and `updateName` select/return `role` (repository tests asserting SQL text and values).
- [ ] AC4: `login` returns a `user` containing the stored `role` (unit test with a mocked credentials row).
- [ ] AC5: `AuthRepository.getSessionForToken` selects `u.role` and maps it onto `user`, with no `needs_renewal` key on `user` (repository test). `authenticate` returns that user, so `GET /api/session` responds with `role` (controller or supertest-style test with the mocked service).
- [ ] AC6: From the repo root, `rg -n 'email, (u\.)?created_at\b' backend/src/modules/user backend/src/modules/auth` prints nothing (every user SELECT/RETURNING lists `role` between `email` and `created_at`). Today it prints matches.
- [ ] AC7: `rg -n "'admin'" backend/src/modules/auth/auth.schema.ts backend/src/modules/auth/auth.service.ts` prints nothing (registration code never mentions admin as an accepted value).
- [ ] AC8: `openapi.ts` `User` has `role`, and the register body has an optional `role` limited to `tenant | landlord` (checked in code review; build passes).
- [ ] AC9: In `backend/`, `npm run build` and `npx vitest run` pass.

## Risks
- Existing unit tests that build `User` fixtures or assert exact SQL/results need `role` added.
- A client that sends `role: "admin"` now gets 400 instead of an ignored field. That is intended.

## Test plan
- Change `backend/tests/unit/auth/auth.service.test.ts` (register/login/authenticate with `role`), `backend/tests/unit/auth/auth.repository.test.ts` (session SQL and mapping), and add `backend/tests/unit/user/user.repository.test.ts` (`sql` as `vi.fn()`, same pattern as the auth repository test). Controller/session test where a similar one exists.
- Commands (in `backend/`): `npm ci` (fresh worktree), `npx vitest run`, `npm run build`. From the repo root: the AC6 and AC7 `rg` commands.

Skills: superpowers:brainstorming ✅ · superpowers:writing-plans ✅
