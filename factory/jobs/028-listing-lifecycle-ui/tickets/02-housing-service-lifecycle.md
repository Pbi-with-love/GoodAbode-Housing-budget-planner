# 02: Listing transition and my-listings service calls

**Blocked by:** none
**ACs:** AC2, AC3, AC4
**Files:**
- modify `frontend/src/lib/housing.ts` (add the `ListingAction` type only)
- modify `frontend/src/services/housingService.ts`
- modify `frontend/src/services/housingService.test.ts`

**Done when:**
- [ ] `transitionListing` and `fetchMyListings` exist with the signatures below
- [ ] service errors keep the backend message and expose the HTTP `status`
- [ ] the new service tests fail before the implementation and pass after it
- [ ] `npx vitest run src/services/housingService.test.ts` passes

**Goal:** give `/housing` the two calls the lifecycle needs, using `readListing`, `readOptionPage` and the existing
`requireSuccess` so error text matches every other housing call.

**Interfaces:**
- `export type ListingAction = 'publish' | 'mark-rented' | 'archive'` in `lib/housing.ts`
- `export async function transitionListing(session: AuthSession, id: string, action: ListingAction): Promise<HousingOption>`
- `export async function fetchMyListings(session: AuthSession, status?: ListingStatus): Promise<HousingOption[]>`
- request errors are `Error & { status: number }`; `requireSuccess` throws them.

Notes:
- `transitionListing` posts to `${LISTINGS_API}/${encodeURIComponent(id)}/${action}` with `authenticatedFetch`, no body,
  and parses the response with `requireOneListing`.
- `fetchMyListings` loops `${ME_LISTINGS_API}?page=N&page_size=100`, appends `&status=<status>` when given, stacks
  `readOptionPage(...).items` and stops at `total` or an empty page — mirroring `listHousingOptions`.
- Keep `readPayload`/`requireSuccess` as the single error path; do not add a new error class the page tests must mock.

Follow TDD: extend the test file first, watch it fail, then implement.

- [ ] **Step 1: Tests** — add to `frontend/src/services/housingService.test.ts`, reusing the `session`, `listing`,
  `json` and `page` fixtures:
  - publish path: `transitionListing(session, 'housing-1', 'publish')` → URL `/api/listings/housing-1/publish`,
    `method` `POST`, `Authorization: Bearer tok`, resolves the listing;
  - mark-rented and archive paths: `/api/listings/housing-1/mark-rented` and `…/archive`;
  - 409 `listing_has_no_images` rejects with `Add at least one image before publishing.` and
    `toMatchObject({ status: 409 })`;
  - 409 `invalid_status_transition` keeps the backend text and `status === 409`;
  - `fetchMyListings(session)` → `/api/me/listings?page=1&page_size=100`, bearer header, items returned;
  - `fetchMyListings(session, 'draft')` → `…&status=draft`;
  - two-page response (`total: 3`) → two requests, three items;
  - 403 → rejects with `status === 403`.
- [ ] **Step 2: RED** — run `npx vitest run src/services/housingService.test.ts`; expected failure: the two exports are
  missing / errors have no `status`.
- [ ] **Step 3: GREEN** — implement in `lib/housing.ts` and `services/housingService.ts`.
- [ ] **Step 4: Verify** — run `npx vitest run src/services/housingService.test.ts`; every earlier test in the file
  still passes (same messages, same URLs).
- [ ] **Step 5: Commit**
```bash
git add frontend/src/lib/housing.ts frontend/src/services/housingService.ts frontend/src/services/housingService.test.ts
git commit -m "feat: add listing transition and my-listings service calls"
```
