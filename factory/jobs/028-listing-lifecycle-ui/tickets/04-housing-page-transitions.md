# 04: Publish, mark rented and archive from a listing row

**Blocked by:** 03
**ACs:** AC9, AC10, AC11
**Files:**
- modify `frontend/src/pages/HousingPage.tsx`
- modify `frontend/src/pages/HousingPage.css`
- modify `frontend/src/pages/HousingPage.test.tsx`

**Done when:**
- [ ] each row offers exactly the transitions its status allows, for the owner or an admin
- [ ] a successful transition replaces the row with the returned listing
- [ ] the row is disabled while its transition runs, and a failure shows its message inline
- [ ] the page tests for these cases fail before the change and pass after it

**Goal:** finish the lifecycle in the UI so a landlord can move a listing through draft → published → rented →
archived and back to published, seeing backend conflicts as text.

**Interfaces:**
- `allowedActions(option)` → `ListingAction[]`: `draft` → `['publish', 'archive']`, `published` →
  `['mark-rented', 'archive']`, `rented` → `['publish', 'archive']`, `archived` → `[]`, no `status` → `[]`.
- ownership: shown when `role === 'admin'`, `option.owner == null`, or `option.owner.id === user.id`.
- button labels: `Publish`, `Mark rented`, `Archive`; state `transitioningId`, `rowError: { id, message } | null`.
- handler: `transitionListing(session, option.id, action)` → replace the item in `options` by id; on error keep the
  item and set `rowError`. Buttons in that row get `disabled` and the `<li>` gets `aria-busy="true"`.
- the inline error renders as `<p className="housing-option-list__error" role="alert">{message}</p>`.

- [ ] **Step 1: Tests** (in `frontend/src/pages/HousingPage.test.tsx`, landlord fixture with matching `owner`):
  - action sets: assert `Publish`/`Mark rented`/`Archive` presence per status, and that `archived` shows none;
  - ownership: a published listing owned by someone else shows no `Mark rented`/`Archive`; the admin case shows them;
  - one successful transition per action: clicking `Publish` on a draft calls
    `transitionListing(mockSession, 'housing-1', 'publish')` (mock resolves `{ ...draft, status: 'published' }`) and
    `await screen.findByText('Published')`; `Mark rented` → `'mark-rented'` → `Rented`; `Archive` → `'archive'` →
    `Archived`;
  - in flight: `transitionListing` returns a never-resolving promise; after the click the row buttons are disabled
    (`toBeDisabled()`);
  - failure: it rejects with `new Error('Add at least one image before publishing.')`; the text appears in an
    `role="alert"` inside the row and the badge is still `Draft`.
- [ ] **Step 2: RED** — run `npx vitest run src/pages/HousingPage.test.tsx`; expected failure: no transition buttons.
- [ ] **Step 3: GREEN** — implement in `HousingPage.tsx`; add badge/action/error styles in `HousingPage.css` with the
  existing tokens.
- [ ] **Step 4: Verify** — run `npx vitest run src/pages/HousingPage.test.tsx`.
- [ ] **Step 5: Commit**
```bash
git add frontend/src/pages/HousingPage.tsx frontend/src/pages/HousingPage.css frontend/src/pages/HousingPage.test.tsx
git commit -m "feat: publish, mark rented and archive listings from /housing"
```
