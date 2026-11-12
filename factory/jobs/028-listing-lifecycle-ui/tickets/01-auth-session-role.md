# 01: Tolerant session user role, phone and avatar

**Blocked by:** none
**ACs:** AC1
**Files:**
- modify `frontend/src/lib/auth.ts`
- create `frontend/src/lib/auth.test.ts`

**Done when:**
- [ ] `AuthUser` has optional `role`, `phone`, `avatar_url`; `userRole()` defaults to `tenant`
- [ ] `isAuthUser` accepts the new keys when present, rejects an unknown role, still accepts the old shape
- [ ] the parser adds no default keys to a payload that lacks them
- [ ] `npx vitest run src/lib/auth.test.ts` passes

**Goal:** the session user can carry the v2 identity fields (API-PLAN-02 §4 `UserSchema`) without invalidating
sessions stored before the change, and without changing what `readAuthSession` returns for old fixtures.

**Interfaces:**
- `export type UserRole = 'tenant' | 'landlord' | 'admin'`
- `export type AuthUser = { id: string; name: string; email: string; created_at: string; role?: UserRole; phone?: string | null; avatar_url?: string | null }`
- `export function userRole(user: AuthUser | null | undefined): UserRole` → `user?.role ?? 'tenant'`

Follow TDD: write the test file first, watch it fail, then implement.

- [ ] **Step 1: Test** — in the new `frontend/src/lib/auth.test.ts` cover:
  - a user with `role: 'landlord', phone: '+358 40 123 4567', avatar_url: 'https://example.com/a.webp'` is accepted
    and returned as-is (`toEqual`);
  - a user with no new keys is accepted, and `userRole(user)` is `'tenant'`;
  - `userRole({ ...user, role: 'admin' })` is `'admin'`; `userRole(null)` is `'tenant'`;
  - `role: 'owner'`, `phone: 42` and `avatar_url: 7` each make `readAuthSession` return `null`;
  - `readAuthSession(session)` with a legacy session fixture returns an object with exactly the old keys
    (`expect(readAuthSession(session)).toEqual(session)` and `expect(result!.user).not.toHaveProperty('role')`).
- [ ] **Step 2: RED** — run `npx vitest run src/lib/auth.test.ts`, expected failure: `userRole` is not exported.
- [ ] **Step 3: GREEN** — implement the type and validators in `frontend/src/lib/auth.ts` only.
- [ ] **Step 4: Verify** — run `npx vitest run src/lib/auth.test.ts`.
- [ ] **Step 5: Commit**
```bash
git add frontend/src/lib/auth.ts frontend/src/lib/auth.test.ts
git commit -m "feat: parse the session user's role, phone and avatar tolerantly"
```
