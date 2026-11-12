VERDICT: PASS

Additive only: `User` gains nullable `phone` and `avatar_url`, and `PATCH /api/account` widens its body to `{ name?, phone? }` (a `{ name }` request stays valid). The frontend does not break: `/api/account` is only called from `frontend/src/services/authService.ts` with `{ name }`. `openapi.ts` registers the new `User` fields and the PATCH body. Errors keep the `{ error, code }` style (`Phone number is invalid.`, `Provide name or phone to update.`). No private fields are leaked.

## Required
None.

## Optional
1. `backend/src/openapi.ts` PATCH body line is long (formatting only). The 200 response should reference `User`, so confirm it does.
2. `avatar_url` is always `null` until P4-3, as the spec says.

Skills: none (independent review)
