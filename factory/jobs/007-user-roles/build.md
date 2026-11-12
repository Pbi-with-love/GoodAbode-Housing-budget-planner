# Build — 007-user-roles

CodeGraph: unavailable (used Grep/Read).

## Round 1
- Summary: `User.role` added; register accepts optional `role` (tenant|landlord, default tenant, else 400); every user SELECT/RETURNING and the session lookup return `role`; OpenAPI updated.
- Tickets: 01 ✅ · 02 ✅
- TDD: AC1 RED `passes landlord and explicit tenant roles to createUser` + updated createUser arity assertion failed (createUser got 3 args) → GREEN · AC2 RED `rejects role %j with 400` (x5) failed (no role validation) → GREEN · AC3 RED `UserRepository` tests failed (SQL lacked role) → GREEN · AC4 RED `returns the stored role` (login dropped role) → GREEN · AC5 RED repository test failed (SQL lacked `u.email, u.role, u.created_at`) → GREEN; service test `returns the role from the session lookup` passes (authenticate returns repo user as-is). No session controller/integration test exists, so no extra test there.
- Verification: `npx vitest run` → `Tests  276 passed (276)`; `npm run build` → `tsc` clean; AC6 `rg` → no output; AC7 `rg` → no output.
- Commits: `7abaf62 feat: return role from the session and document it in OpenAPI` · `1f2870a feat: accept tenant or landlord role on register`
- Skipped / risks: Real-file differences from spec: `getUserCredentials` SELECT is `email, role, password_hash, created_at` (role after email, password_hash sits before created_at; AC6 still passes). Zod 3.24 `{ message }` on `z.enum` yields the custom message for all five bad values (tested). AC8 is code-review only (openapi.ts edited). Frontend types untouched (out of scope). Commit 1 contains the session/openapi files, commit 2 the rest (not strictly per ticket).

Skills: ponytail:ponytail ✅ (injected by hook) · superpowers:test-driven-development ❌ not loaded via Skill tool (followed red→green manually) · superpowers:verification-before-completion ❌ not loaded (ran commands and pasted output)
