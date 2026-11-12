VERDICT: PASS

## Required
None.

## Optional
1. `backend/src/modules/auth/auth.service.ts:26` runs `.errors[0]` on the Zod error as before. This is not new and is fine. The register path has no rate limit, but that is out of scope here.
2. The DB `CHECK` and the Zod enum are the only guards against `admin`. Nothing in `src/` writes `role` except `createUser`, so this is fine. A future admin-role endpoint (P2-11) must use its own `req.user.role === 'admin'` check.

## Checked
- CodeGraph: unavailable (used Grep/Read).
- Registering as admin: `role` goes through `z.enum(['tenant','landlord'])` in `auth.schema.ts`. `admin`, `Admin`, `''`, `null`, numbers and arrays all return 400, and the unit tests cover this. The controller passes only `body?.role`, so there is no spread or mass assignment. Extra body keys are dropped by Zod. `createUser` takes `parsed.data.role ?? 'tenant'` and the role is a bound postgres.js parameter, not concatenated SQL.
- Other paths to a role: a grep of `src/` finds no `UPDATE ... role`, no other `INSERT INTO users`, and no other `createUser` caller. `updateName` sets only `name`. So there is no way to become admin through the API.
- Role source: `getSessionForToken` reads `u.role` from the DB on every request (no Redis cache after job 004), so `req.user.role` is never taken from the client. A role change shows on the next request.
- Leaks: `login` builds `user` field by field and leaves out `password_hash`. `role` is not a private field, and the spec exposes it only to the user's own session and login. No phone or avatar was added. `needs_renewal` stays off `user`.
- No new dependencies, secrets or frontend changes. The diff has no migration SQL.

Skills: none (independent review)
