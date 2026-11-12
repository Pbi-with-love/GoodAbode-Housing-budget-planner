# 03: Role-based loading and status badges on /housing

**Blocked by:** 01, 02
**ACs:** AC5, AC6, AC7, AC8
**Files:**
- modify `frontend/src/pages/HousingPage.tsx`
- modify `frontend/src/pages/HousingPage.css`
- modify `frontend/src/pages/HousingPage.test.tsx`

**Done when:**
- [ ] landlord/admin load `fetchMyListings`; tenant/guest load `listHousingOptions`
- [ ] a 403 from `fetchMyListings` falls back to `listHousingOptions`; other failures show the existing retry error
- [ ] each row shows the status badge when `status` is set, and nothing when it is absent
- [ ] the page tests for these cases fail before the change and pass after it

**Goal:** drafts, rented and archived listings become visible to their owners, without removing public browsing for
everyone else.

**Interfaces:**
- Consumes `userRole` (`lib/auth.ts`), `fetchMyListings`, `transitionListing` (`services/housingService.ts`).
- `const role = userRole(user); const managesListings = session !== null && (role === 'landlord' || role === 'admin');`
- A module-level `loadHousingOptions(session, managesListings)` returns `fetchMyListings(session)` and, on an error
  whose `status === 403`, `listHousingOptions()`; it is shared by the mount effect and the retry button.
- `STATUS_LABELS: Record<ListingStatus, string>` = draft `Draft`, published `Published`, rented `Rented`,
  archived `Archived`; rendered as `<span className="housing-option-list__badge housing-option-list__badge--<status>">`.

Update the existing test module mock so it exports `fetchMyListings`, `transitionListing` (ticket 04) as `vi.fn()`.
Keep the current `mockSession` and add `role`-carrying fixtures only where the case needs them.

- [ ] **Step 1: Tests** (in `frontend/src/pages/HousingPage.test.tsx`):
  - landlord: `fetchMyListings` resolves `[{ ...hervanta, status: 'draft' }]`; the heading appears and
    `listHousingOptions` was not called;
  - admin: same with `role: 'admin'`;
  - tenant (`role: 'tenant'`) and the signed-out context (`session: null`): `listHousingOptions` is used and
    `fetchMyListings` is not called;
  - 403 fallback: `fetchMyListings` rejects with `Object.assign(new Error('Not a landlord or admin.'), { status: 403 })`;
    the public listing renders;
  - badge: four listings with `draft`/`published`/`rented`/`archived` render `Draft`, `Published`, `Rented`,
    `Archived`; the existing badge-less fixture renders none of those words as a badge.
- [ ] **Step 2: RED** — run `npx vitest run src/pages/HousingPage.test.tsx`; expected failure: the page still calls
  `listHousingOptions` for landlords / no badge is rendered.
- [ ] **Step 3: GREEN** — implement the load path and badge in `HousingPage.tsx`; add badge styles in
  `HousingPage.css` using `--border`, `--panel`, `--text`, `--accent`, `--ok` only.
- [ ] **Step 4: Verify** — run `npx vitest run src/pages/HousingPage.test.tsx`; the four pre-existing page tests still
  pass.
- [ ] **Step 5: Commit**
```bash
git add frontend/src/pages/HousingPage.tsx frontend/src/pages/HousingPage.css frontend/src/pages/HousingPage.test.tsx
git commit -m "feat: load landlord and admin listings with status badges on /housing"
```
