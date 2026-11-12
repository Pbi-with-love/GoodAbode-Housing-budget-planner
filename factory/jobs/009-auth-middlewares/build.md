# Build — 009-auth-middlewares

CodeGraph: unavailable (disconnected; used Grep/Read).

## Round 1
- Summary: `authenticate()` now throws `session_invalid`. Added `createOptionalAuthMiddleware`; `createAuthMiddleware` (requireAuth) delegates to it after the no-header check. Added `requireRole(...roles)`. No router/app.ts/openapi change.
- Tickets: 01 ✅ · 02 ✅
- TDD: AC1 RED `throws 401 AppError when token is invalid` failed with "expected 'unauthorized' to be 'session_invalid'" → GREEN · AC2–AC6 RED `authenticate.test.ts` failed with "createOptionalAuthMiddleware is not a function" / code `unauthorized` instead of `session_invalid` → GREEN · AC7 RED `requireRole` "is not a function" → GREEN
- Verification (verification-before-completion): `npx vitest run` → `Tests  299 passed (299)` (37 files passed); `npm run build` → exit 0; AC8 `rg` and `git diff --name-only main...HEAD ...` both print nothing.
- Commits: `7ff6a05 feat: optional auth middleware and session_invalid code` · `4938e81 feat: requireRole middleware`
- Skipped / risks: `requireRole` role type taken from `AuthenticatedRequest['user']['role']` (same as `User['role']`). Only the `authenticate()` throw line in auth.service.ts changed, so job 010 conflicts are unlikely.

Skills: superpowers:test-driven-development ✅ · ponytail:ponytail ✅ (hook-loaded) · superpowers:verification-before-completion ✅
