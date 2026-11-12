# 02: Role in the session lookup and OpenAPI
**Blocked by:** 01
**ACs:** AC5, AC6, AC8, AC9
**Files:** modify `backend/src/modules/auth/auth.repository.ts`, `backend/src/openapi.ts`, `backend/tests/unit/auth/auth.repository.test.ts`, `backend/tests/unit/auth/auth.service.test.ts` (fixtures)
**Done when:**
- [ ] Read the real worktree `auth.repository.ts` first (job 004 version: `getSessionForToken` returns `{ user, needsRenewal }`).
- [ ] The `getSessionForToken` SELECT lists `u.id, u.name, u.email, u.role, u.created_at` (order `email, role, created_at`), still with `s.expires_at > NOW()` and the `needs_renewal` column. The mapped `user` has `role` and no `needs_renewal` key.
- [ ] Test first: the repository test asserts the SQL contains `u.role` and the mapping includes `role`; a service test shows `authenticate` returns the user with `role` from the repo (so `GET /api/session`, which returns `req.user`, includes it). If a session controller/integration test exists, add a `role` assertion there.
- [ ] `openapi.ts`: `User` schema adds `role: z.enum(['tenant','landlord','admin'])`; register body adds `role: z.enum(['tenant','landlord']).optional()`.
- [ ] `rg -n 'email, (u\.)?created_at\b' backend/src/modules/user backend/src/modules/auth` (repo root) prints nothing.
- [ ] `npx vitest run` and `npm run build` pass in `backend/`.

## Steps
1. Add the failing repository and service assertions.
2. Run `npx vitest run`; expect failures.
3. Edit the repository SELECT and mapping, then `openapi.ts`.
4. Run `npx vitest run`, `npm run build`, and the `rg` command; commit `feat: return role from the session and document it in OpenAPI`.
