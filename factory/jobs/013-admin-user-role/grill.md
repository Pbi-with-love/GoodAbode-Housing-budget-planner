# Grill: 013 admin change user role (P2-11)

CodeGraph: indexed checkout is stale (branch `integrate_backend`: no `requireRole`, old `UserRepository`). No shell, so
`git show main:` was not possible. Auth, user, middleware and shared files were read from the worktree
`.claude/worktrees/factory-011-amenity-admin-crud/backend/` (branched from main after 004/007/009/010). Its amenities
module, `app.ts` amenities lines and `openapi.ts` amenity section are job 011's in-progress work, not main.

## Settled
- Endpoint → `PATCH /api/admin/users/{id}/role`, admin only, body `{ role }` → API-PLAN-02 §4 table line 104, §4 permissions line 70.
- Allowed roles → `tenant | landlord | admin`; an admin may grant `admin` → §4 line 59. DB has `CHECK (role IN (...))` → `migrations/0003...sql:1-2`. `Role` type in `user.model.ts:1`.
- Auth chain → `authenticate` then `requireRole('admin')`: no token 401 `unauthorized`, bad token 401 `session_invalid`, non-admin 403 `forbidden` → `middleware/authenticate.ts:23-40`.
- Does the role change take effect immediately? → yes: `authenticate` reads `auth_sessions JOIN users` on every request, no Redis cache → `auth.service.ts:66-77` (job 004).
- Ending sessions → reuse `AuthService.revokeAllSessions(userId)` → `AuthRepository.deleteUserSessions` (`auth.service.ts:96-98`, `auth.repository.ts:44-49`), built for P2-11 (job 004 spec).
- Error body → `{ error, code }` via `AppError` → §1, `shared/errors.ts`.
- Validation in the service with `safeParse`, first Zod message → 400 → repo.md.
- Where it lives → auth module: `AuthService` already holds `userRepo` and `revokeAllSessions`; `auth.routes.ts` imports `requireRole` directly, so `app.ts` needs **no change** (keeps clear of jobs 011/012).
- Write → new `UserRepository.updateRole(userId, role)`: `UPDATE users SET role = …, updated_at = NOW() WHERE id = … RETURNING id, name, email, role, phone, NULL AS avatar_url, created_at` (same RETURNING as `updateAccount`, `user.repository.ts:34`).

## Assumed
- Response `200` with the updated full `User` (`UserSchema`, incl. email/phone; admin-only, so no leak).
- Unknown user id → 404 `user_not_found`, message `User was not found.`. Path id not a UUID → same 404 without touching the DB (else Postgres 22P02 → 500); same pattern as job 011.
- Body: `role` missing or not one of the three → 400 `bad_request`, message `Role must be tenant, landlord or admin.`. Unknown keys ignored (Zod strip), like every other schema.
- An admin changing **their own** role → 403 `cannot_change_own_role`, message `You cannot change your own role.`, checked before any DB call. Reason: self-demotion ends the admin's own sessions and can leave zero admins, fixable only by SQL on the live DB.
- Setting the role the user already has → still 200 and still ends their sessions (no read-before-write; idempotent, admin-only). Simpler than a compare; double submit just logs the user out again.
- Order: update role, then `revokeAllSessions`. Not one transaction: if the delete fails the request is 500 but the new role is already live (read per request), and a retry is idempotent.
- Sessions are ended only for the target user, never the calling admin.
- OpenAPI: new `// ─── Admin endpoints` section after the Account section, tag `Admin`, inline error responses (job 011's `err` helper may not be on main yet).

## Alternatives considered
- New `admin` or `users` module with its own service/router: needs `app.ts` wiring (shared with 011/012) and a second service depending on `AuthService`. Not worth it for one endpoint.
- Route in `user` module: user module has no service/routes and auth already depends on user; would invert the dependency.
- One SQL transaction (update + delete sessions) in a repository: spans two repositories; the per-request DB read already makes the role effective at once.
- Skip revoke when the role is unchanged: needs a read or a `RETURNING old role` trick to tell "same role" from "not found". Little benefit.
- Allow self-change: risks a zero-admin system. Rejected as default; approver can overturn.
- "Last admin" count check instead of self-change ban: more SQL and still racy; the self ban covers the common case.
- Frontend admin UI: not asked.

## Open
None. The self-change ban and the always-revoke behaviour are Assumed defaults the approver can overturn without changing the shape of the work.
