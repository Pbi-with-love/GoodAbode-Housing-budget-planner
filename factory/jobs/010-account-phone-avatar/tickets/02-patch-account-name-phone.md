# 02: PATCH /api/account accepts { name?, phone? }
**Blocked by:** 01
**ACs:** AC1, AC2, AC3, AC4, AC7, AC8, AC9, AC10
**Files:**
- modify `backend/src/modules/user/user.schema.ts` (add `PhoneSchema`)
- modify `backend/src/modules/auth/auth.schema.ts` (`UpdateProfileSchema`)
- modify `backend/src/modules/user/user.repository.ts` (`updateName` → `updateAccount`)
- modify `backend/src/modules/auth/auth.service.ts` (`updateName` → `updateAccount`)
- modify `backend/src/modules/auth/auth.controller.ts`, `backend/src/modules/auth/auth.routes.ts`
- modify `backend/src/openapi.ts` (`/api/account` path only)
- modify `backend/tests/unit/auth/auth.schema.test.ts`, `backend/tests/unit/auth/auth.service.test.ts`, `backend/tests/unit/user/user.repository.test.ts`

**Done when:**
- [ ] AC1–AC4 unit tests pass.
- [ ] `rg -n '\bupdateName\b' backend/src backend/tests frontend/src` (repo root) prints nothing.
- [ ] `git diff --name-only main...HEAD -- backend/src/app.ts backend/src/middleware backend/migrations frontend` prints nothing.
- [ ] `npx vitest run` and `npm run build` pass in `backend/`.

**Interfaces:**
- Consumes: `User` from ticket 01; RETURNING fragment `id, name, email, role, phone, NULL AS avatar_url, created_at`.
- Produces:
  - `PhoneSchema` (`user.schema.ts`): input `string | null`, output `string | null`.
  - `UpdateProfileSchema` output `{ name?: string; phone?: string | null }`; `UpdateProfileInput` = its infer type.
  - `UserRepository.updateAccount(userId: string, fields: { name?: string; phone?: string | null }): Promise<User | undefined>`
  - `AuthService.updateAccount(userId: string, body: unknown): Promise<User>`
  - `AuthController.updateAccount` (arrow property, like the old `updateName`); route
    `router.patch('/api/account', authenticate, controller.updateAccount)`.

## Review Focus
- Phone of only spaces → stored as NULL, not `''`.
- `{ name: '  ', phone: '0401234567' }` → 400 name error; nothing written.
- `{ phone: 4012345678 }` (number) → 400, not coerced.
- `{ name: 'Jane' }` (the frontend's request) leaves an existing phone untouched (repository receives no `phone` key).
- `{ email: 'x@y.z' }` → 400 `Provide name or phone to update.`, never a silent 200.

- [ ] **Step 1: Write failing schema tests** (`auth.schema.test.ts`)
  - `PhoneSchema` accepts: `null`→`null`; `''`, `'   '`→`null`; `' +358 40 123 4567 '`→`'+358 40 123 4567'`;
    `'(040) 123-4567'`→ same.
  - `PhoneSchema` rejects with `Phone number is invalid.`: `'12345'` (5 digits), `'1234567890123456'` (16 digits),
    `'abc123456'`, `'+-------'`, `'1+23456789'`, `'040' + ' '.repeat(25) + '1234'` (32 chars, 7 digits);
    `4012345678` (number) rejected (any message).
  - `UpdateProfileSchema`: `{ name: 'Jane' }` → toEqual `{ name: 'Jane' }` and `'phone' in data` is false;
    `{ phone: null }` → `{ phone: null }`; `{ name: 'Jane', phone: '0401234567' }` ok;
    `{}` and `{ email: 'x@y.z' }` → first message `Provide name or phone to update.`;
    `{ name: null }`, `{ name: '' }` rejected; `{ name: '  ', phone: '0401234567' }` rejected.
- [ ] **Step 2: Run** `npx vitest run tests/unit/auth/auth.schema.test.ts` in `backend/`. Expected: FAIL (`PhoneSchema` not exported).
- [ ] **Step 3: Implement**
  - `PhoneSchema` in `user.schema.ts`: `null` passes; string is trimmed, `''` → `null`; else must match
    `/^\+?[0-9 ()-]+$/`, have 6–15 digits and length ≤ 30, message `Phone number is invalid.`
    (e.g. `z.union([z.null(), z.string().trim().transform(...).refine(...)])`; any shape that meets the tests).
  - `UpdateProfileSchema = z.object({ name: NameSchema.optional(), phone: PhoneSchema.optional() })` with a refine,
    message `Provide name or phone to update.`, true when `name !== undefined || phone !== undefined`
    (`phone: null` and `''`→`null` count as present).
- [ ] **Step 4: Run** the schema tests. Expected: PASS.
- [ ] **Step 5: Write failing service + repository tests**
  - `auth.service.test.ts`: rename the `updateName()` block to `updateAccount()`; mock `userRepo.updateAccount`.
    Cases: `{ name: 'Jane' }` → repo called with `(id, { name: 'Jane' })`; `{ phone: null }` → `(id, { phone: null })`;
    `{ phone: ' +358401234567 ' }` → `(id, { phone: '+358401234567' })`; returns the repo user; `{}` → 400 AppError
    `Provide name or phone to update.`, repo not called; repo returns `undefined` → 404.
  - `user.repository.test.ts`: `updateAccount(id, { phone: null })` issues one tagged query whose text contains
    `UPDATE users`, `updated_at = NOW()`, `phone` and `NULL AS avatar_url` after `RETURNING`, and whose values contain
    `id`; the `sql(obj)` helper call receives `{ phone: null }` (make the mock return a marker for plain calls).
- [ ] **Step 6: Run** `npx vitest run tests/unit`. Expected: new tests FAIL.
- [ ] **Step 7: Implement**
  - `UserRepository.updateAccount`: `UPDATE users SET ${this.sql(fields)}, updated_at = NOW() WHERE id = ${userId}
    RETURNING id, name, email, role, phone, NULL AS avatar_url, created_at`. If the mock can't model `sql(fields)`,
    use the fixed-SQL fallback in spec Risks and adjust the test to it.
  - `AuthService.updateAccount`: same flow as the old `updateName` (safeParse → first message →
    `AppError.badRequest`; `notFound` when undefined), passing `parsed.data` to `userRepo.updateAccount`.
  - Controller `updateAccount` (rename only) and the route line.
  - `openapi.ts` `/api/account`: body `z.object({ name: z.string().optional(), phone: z.string().nullable().optional() })`,
    description `Update the current user's name and/or phone`.
- [ ] **Step 8: Verify** in `backend/`: `npx vitest run` and `npm run build` pass. From the repo root: the `rg` and
  `git diff` commands in Done when print nothing.
- [ ] **Step 9: Commit** `feat: PATCH /api/account accepts name and phone`
