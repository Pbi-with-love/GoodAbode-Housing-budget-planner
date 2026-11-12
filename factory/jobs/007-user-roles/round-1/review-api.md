VERDICT: PASS

CodeGraph: unavailable (used Grep/Read).

## Required
None.

Checked:
- `role` on `User` (`user.model.ts`) and openapi `User` is `enum tenant|landlord|admin`, matching API-PLAN-02 §4 `UserSchema`. Register, login (`auth.service.ts` maps `credentials.role`) and the session (`getSessionForToken` selects `u.role`) all return it.
- Register body `role` is optional and limited to `tenant|landlord` in both Zod (`auth.schema.ts`) and openapi, matching §3 line 95. The 400 `Role must be tenant or landlord.` is documented under register's existing 400 response (`ErrorSchema`). `AppError.badRequest` emits `{ error, code: 'bad_request' }`, which is a stable snake_case code and meets §1.
- Frontend: `frontend/src/lib/auth.ts` `isAuthUser` and `isAuthSession` check only id, name, email and created_at. They ignore extra keys, so the added `role` does not break parsing. No field was renamed or removed, so there is no breaking change.
- No private fields leak: no phone, avatar or password_hash in the `User` shape.

## Optional
1. `auth.service.ts` register: pass a specific code, e.g. `AppError.badRequest(msg, 'invalid_role')`, so clients can branch on it. It currently falls back to the generic `bad_request`, the same as neighbouring validation errors.
2. The frontend `AuthUser` type does not declare `role`. This is out of scope per the spec; pick it up in the frontend register job.

Skills: none (independent review)
