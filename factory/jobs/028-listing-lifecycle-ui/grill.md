# Grill — 028-listing-lifecycle-ui

CodeGraph: unavailable (no codegraph tool in this session; read the worktree files directly).

## Settled

1. Which endpoints drive the page? → `GET /api/listings` (public search) for guests/tenants, `GET /api/me/listings` for
   signed-in landlords/admins, and `POST /api/listings/{id}/publish|mark-rented|archive` for the transitions. → feature
   request; API-PLAN-02 §4 endpoint table (line 103), §5 listing endpoint table and transition table (lines 165–178).
2. What does a transition return and what may it refuse? → 200 with the updated `Listing`; `409 invalid_status_transition`
   for any move outside the table; `409 listing_has_no_images` when publishing a listing with zero images. → §5,
   `backend/src/modules/housing/housing.service.ts:231-233`, `backend/src/openapi.ts:874-876`.
3. Which moves does the UI offer? → `publish` for `draft` and `rented`, `mark-rented` for `published`, `archive` for
   `draft`/`published`/`rented`; nothing for `archived`. → §5 transition table, `housing.model.ts` `LISTING_TRANSITIONS`.
4. Who may transition? → owner or admin (§4 permissions row "Edit, publish, mark-rented, archive, delete listing"). The
   page therefore renders transition buttons only when the listing has no owner, its owner is the session user, or the
   session user is an admin. → §4 table, `canView`/owner rules.
5. `/api/me/listings` is landlord/admin only: no token → 401, tenant → 403 `forbidden`. → line 103, backend
   `user.routes.ts:13` (`authenticate`, `requireRole('landlord','admin')`).
6. Role default for old sessions: a stored session without `role` is treated as `tenant`. → feature request.
7. Which existing call throws on 403 so the page can fall back? → the new `fetchMyListings` must expose the HTTP status.
   The response envelope is `{ error, code }`, so the service error carries `status` and the page tests `status === 403`.
8. `fetchMyListings` returns all pages, like `listHousingOptions` does today: `page_size=100`, then subsequent pages
   until `total` is reached or a page is empty. → existing `housingService.ts:63-84`; page needs every own listing on
   screen.

## Assumed

1. `AuthUser.role`, `phone` and `avatar_url` stay **optional** in the type. `authService.test.ts` asserts
   `loginAccount()` resolves `toEqual(session)` with a fixture that has no new keys, so the parser validates the new
   fields when present but never adds defaults to the stored object. Consumers default a missing role to `tenant`
   through `userRole()` in `lib/auth.ts`.
2. A present but unknown `role` (e.g. `"owner"`) makes the session invalid, matching how the parser already rejects a
   malformed user shape. `phone`/`avatar_url` must be string, null or absent.
3. The guest/tenant load path keeps the current call `listHousingOptions()` with no session (no behaviour change for
   them); the landlord/admin path uses `fetchMyListings(session)` and falls back to `listHousingOptions()` only on
   HTTP 403. Other failures surface as the page's existing load error with a retry button.
4. A listing without a lifecycle `status` (legacy/public fixture) shows no badge and no transition buttons.
5. After a successful transition the page replaces that row with the returned listing instead of refetching; the
   inline error lives on the row (`role="alert"`) and is cleared when another transition starts.
6. "Disable the row while a transition is in flight" means every button of that row is disabled and the row carries
   `aria-busy="true"`; the rest of the list stays usable.
7. Status badge labels are `Draft`, `Published`, `Rented`, `Archived`. Styling reuses the CSS tokens (`--border`,
   `--panel`, `--text`, `--accent`, `--ok`); no new hard-coded colours.
8. `ListingAction` type is added to `lib/housing.ts` because the service and page both need it and no such type exists.

## Alternatives considered

- Require `role` on `AuthUser` and update every fixture: breaks out-of-scope `authService.test.ts`/`AccountPage.test.tsx`
  and gives no runtime benefit. Rejected.
- Detect the 403 by message text: brittle against wording changes. Rejected.
- Refetch the whole list after each transition: extra request and a flicker; the response already carries the listing.
  Rejected.
- Show transition buttons purely by status, without ownership: tenants' public search would offer Archive on other
  people's listings and always end in 403. Rejected.
- Separate `/api/me/listings` page: the request says `/housing` must show drafts, not a new route. Rejected.

## Open

None.
