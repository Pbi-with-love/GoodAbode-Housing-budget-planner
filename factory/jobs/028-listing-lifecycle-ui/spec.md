# Listing lifecycle on /housing

## Problem

`/housing` lists only `GET /api/listings`, which returns published listings only. A landlord who creates a listing
gets a draft back and then cannot find it again: drafts, rented and archived listings never appear, and there is no
way to publish, mark rented or archive from the UI. The session user type also has no `role`, `phone` or `avatar_url`,
so the page cannot tell a landlord from a tenant.

API-PLAN-02 §4 (permissions), §5 (listing endpoints and the status transition table).

## Proposed behaviour

For signed-in users, `/housing` drives the v2 lifecycle:

- `lib/auth.ts`: `AuthUser` gains optional `role: 'tenant' | 'landlord' | 'admin'`, `phone: string | null` and
  `avatar_url: string | null`. The parser accepts them when present and leaves them absent otherwise, so a session
  stored before this change still parses. `userRole(user)` returns the role, defaulting a missing one to `tenant`.
- `services/housingService.ts`:
  - `transitionListing(session, id, action)` → `POST /api/listings/{id}/publish|mark-rented|archive` with the bearer
    token, returns the updated `HousingOption` read with `readListing`.
  - `fetchMyListings(session, status?)` → paginated `GET /api/me/listings` (`page_size=100`, `?status=` when given),
    following pages and returning every item read with `readOptionPage`.
  - Both use the existing `requireSuccess`; the thrown error carries the HTTP `status` and the backend `error` text, so
    `409 invalid_status_transition` ("Listing cannot go from draft to archive." style) and `409 listing_has_no_images`
    ("Add at least one image before publishing.") reach the user as text.
- `pages/HousingPage.tsx`:
  - Signed-in landlord/admin without a 403 loads `fetchMyListings`; tenant, guest, or a 403 from that endpoint loads
    `listHousingOptions()` (public search) instead.
  - Each row shows a status badge (`Draft`, `Published`, `Rented`, `Archived`) when the listing has a `status`.
  - Transition buttons follow the transition table and ownership: Publish for draft/rented, Mark rented for published,
    Archive for anything not archived; only when the session user is the owner or an admin.
  - The row's buttons are disabled and the row is `aria-busy` while its transition is in flight; a failed transition
    shows its backend message inline on that row.

## Out of scope

- Backend changes of any kind (owned by earlier jobs).
- A listings filter UI (`?status=` in the page), pagination controls, or a separate "my listings" route.
- Image upload from the page; publishing without images simply surfaces the backend 409 text.
- Changing the existing Edit/Delete behaviour, the create form, or the page copy beyond the badge and actions.
- Owner/role gating of the existing Edit/Delete buttons.

## Acceptance criteria

- [ ] AC1: `readAuthSession` accepts a user with `role: 'landlord'`, `phone: null` and `avatar_url: 'https://…'` and
  keeps those values; a user without `role` still parses and `userRole()` returns `'tenant'` for it. A user with
  `role: 'owner'` is rejected, and a session fixture without the new keys resolves unchanged (no added default keys).
- [ ] AC2: `transitionListing(session, 'housing-1', 'publish')` sends `POST /api/listings/housing-1/publish` with
  `Authorization: Bearer <token>`, no body, and resolves the listing returned by the server; `mark-rented` and
  `archive` hit their own paths.
- [ ] AC3: A 409 `{ error: "Add at least one image before publishing.", code: "listing_has_no_images" }` rejects with
  that message and `status === 409`; the same holds for `invalid_status_transition`.
- [ ] AC4: `fetchMyListings(session)` requests `/api/me/listings?page=1&page_size=100` with the bearer token and
  follows pages until `total` is reached; `fetchMyListings(session, 'draft')` adds `&status=draft`. A 403 rejects with
  `status === 403`.
- [ ] AC5: A signed-in landlord sees a draft listing loaded through `fetchMyListings` (so drafts are visible), and
  `listHousingOptions` is not called; the same holds for an admin.
- [ ] AC6: A tenant and a guest load through `listHousingOptions` and never call `fetchMyListings`.
- [ ] AC7: When `fetchMyListings` rejects with `status === 403`, the page falls back to `listHousingOptions` and renders
  those listings; a non-403 failure shows the load error with the retry button.
- [ ] AC8: Each status renders its badge text: `Draft`, `Published`, `Rented`, `Archived`; a listing without `status`
  renders no badge.
- [ ] AC9: Per status the row offers exactly the allowed transitions: draft → Publish + Archive; published →
  Mark rented + Archive; rented → Publish + Archive; archived → none. A listing owned by someone else offers none
  (admin excepted).
- [ ] AC10: Clicking Publish on a draft calls `transitionListing(session, 'housing-1', 'publish')` and the row badge
  becomes `Published` without a list refetch; Mark rented and Archive are proven the same way.
- [ ] AC11: While a transition is in flight the row's buttons are disabled; when it fails with
  `Add at least one image before publishing.` that text appears in the row (`role="alert"`) and the badge is unchanged.
- [ ] AC12: In `frontend/`: `npm run lint`, `npm run test:run` and `npm run build` all pass, including every existing
  test.

## Risks

- `/api/me/listings` returns `HousingSummary`, which the page's existing parser accepts; if the backend later drops
  `budget_status` for own listings the page load fails. Covered by AC5's fixture.
- A stale session whose role was downgraded still shows the landlord path until the request returns 403; AC7's
  fallback keeps the page usable.
- `GET /api/listings` does not include drafts, so a landlord whose role is missing from an old stored session sees the
  public search until they log in again. Accepted per the `tenant` default.
- The page keeps Edit/Delete on listings the user does not own (pre-existing behaviour, out of scope); the backend
  answers 403/404 and the existing error line shows it.

## Test plan

- New `frontend/src/lib/auth.test.ts`: AC1 — tolerant role/phone/avatar parsing, missing role → `tenant`, bad role
  rejected, fixture without new keys round-trips unchanged.
- `frontend/src/services/housingService.test.ts`: AC2–AC4 — transition paths and method, bearer header, returned
  listing, 409 messages with `status`, `/api/me/listings` URL/paging/`status` filter and 403 status.
- `frontend/src/pages/HousingPage.test.tsx`: AC5–AC11 — landlord/admin load path, tenant/guest path, 403 fallback,
  badges, per-status action sets, one successful transition per action, in-flight disable and inline error.
- Commands, run inside `frontend/`: `npm ci` when `node_modules` is missing, then `npm run lint`, `npm run test:run`,
  `npm run build`.

Skills: superpowers:brainstorming ❌ unavailable (not installed in this session; applied the same explore →
challenge → alternatives reasoning by hand) · superpowers:writing-plans ❌ unavailable (same; tickets written in
dependency order with a test-first step each)
