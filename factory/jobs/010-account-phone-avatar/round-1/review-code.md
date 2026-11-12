VERDICT: CHANGES

## Commands
- `npx vitest run` (backend) → 339 passed (37 files)
- `npm run build` (backend) → exit 0
- AC7 `rg -n '\bupdateName\b' backend/src backend/tests frontend/src` → no output
- AC9 `git diff --name-only main...HEAD -- backend/src/app.ts backend/src/middleware backend/migrations frontend` → no output; `authenticate()` untouched

## Acceptance criteria
- AC1 ✅ `tests/unit/auth/auth.schema.test.ts` "PhoneSchema" (all listed inputs)
- AC2 ✅ same file "UpdateProfileSchema"
- AC3 ✅ `auth.service.test.ts` "updateAccount()" (exact fields, 400 + no write, 404)
- AC4 ✅ `user.repository.test.ts` "updateAccount sets only the given columns…"
- AC5 ✅ `user.repository.test.ts` (createUser, getUserCredentials), `auth.repository.test.ts` (`u.phone, NULL AS avatar_url`)
- AC6 ✅ `auth.service.test.ts` login `toEqual` with phone set in `mockUser`; register/authenticate pass-through
- AC7 ✅ rg empty + build; route/controller diff correct (no controller test exists)
- AC8 ✅ `openapi.ts` User + PATCH body; build passes
- AC9 ✅
- AC10 ✅

## Required
1. `backend/tests/unit/auth/auth.schema.test.ts` — the file has `describe('PhoneSchema')` and `describe('UpdateProfileSchema')` twice, with the same cases (left over from the two overlapping builders). Doubles the test count and every future change must be made twice. Delete one copy (~50 lines).

## Optional
- Lean: `openapi.ts` PATCH body line is one long line; harmless.
- No source bugs found: `PhoneSchema` in `user.schema.ts` has a single definition (duplicate removed); Zod omits absent keys, so `this.sql(fields)` only sets provided columns; `{}` is blocked by the refine so the SET list is never empty.

Skills: ponytail:ponytail-review ✅
