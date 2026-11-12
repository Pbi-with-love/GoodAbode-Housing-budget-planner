# Factory backlog — docs/API-PLAN-02.md (backend phase)

`/factory next` runs the first unchecked item whose `after` items are merged, and ticks it (`- [x] … → <job-id>`).
Each line is one job on one branch; the `§` reference is where the spec-writer starts. Reviewers for this phase:
security, code, api.

## P0 — Foundations
- [x] **P0-1** Split uncommitted migration 0003: keep users.role, phone, avatar_key and housing_options owner_id, status, available_from, deposit, published_at; backfill existing listings to `published` (published_at = created_at); make it idempotent; move the amenity and image changes into new unapplied 0004/0005 files (§4, §5, §8) → 001-split-migration-0003
- [x] **P0-2** Error responses carry a machine-readable `code` (default per status) and AppError gains `forbidden` (403); the error handler adds codes to invalid-JSON and 500 responses (§1) → 002-error-codes

## P1 — Security and roles
- [x] **P1-1** Sessions: role and lock changes take effect immediately (handle the Redis session cache), sliding renewal when under 7 days remain, daily cleanup of expired sessions (§3) · after P0-2 → 004-session-lifecycle
- [x] **P1-2** Roles: `role` on User; register accepts `tenant | landlord` (default tenant); GET /api/session returns role (§4) · after P0-1, P1-1 → 007-user-roles
- [x] **P1-3** Auth middlewares: optional auth (no token → anonymous, bad token → 401 `session_invalid`), requireAuth, requireRole(...roles) (§3, §4) · after P0-2, P1-2 → 009-auth-middlewares
- [x] **P1-4** Housing budget enrichment uses the session user; remove `?user_id`; anonymous gets `no_budget` (§2) · after P1-3 → 012-housing-session-budget
- [x] **P1-5** requireListingOwner; housing writes need landlord or admin plus ownership; create sets owner_id; standalone location writes become admin-only (§2, §4) · after P0-1, P1-3 → 015-listing-ownership

## P2 — Listings
- [x] **P2-1** Rename budget `status` to `budget_status` in housing summaries, openapi.ts, frontend src/lib and tests in one change (§5) → 003-budget-status-rename
- [x] **P2-2** Listing response shape: lifecycle status, owner (PublicUser), deposit, available_from, published_at, created_at, updated_at (§5 ListingSchema) · after P0-1, P2-1 → 005-listing-response-shape
- [x] **P2-3** /api/listings CRUD with path ids: GET /{id} (non-published → 404 unless owner or admin), POST (draft, owner = session), PATCH partial, DELETE; apply the same visibility to /api/distance?housing_id= (§5) · after P1-5, P2-2 → 017-listings-crud
- [x] **P2-4** Status transitions publish / mark-rented / archive with 409 `invalid_status_transition`; publish sets published_at; the "≥ 1 image" rule waits for P4-2 (§5) · after P2-3 → 021-listing-status-transitions
- [x] **P2-5** GET /api/listings: published only, `page()` pagination (page_size ≤ 100), sort newest / price_asc / price_desc / size_desc; drop the housing:list cache (§1, §5) · after P2-3 → 018-listings-search-page
- [x] **P2-6** Listing search filters: city, housing_type (any of), min_rent, max_rent, max_total, bedrooms_min, min_size_m2, available_by, bbox (§5) · after P2-5 → 019-listing-search-filters
- [x] **P2-7** Listing search by destination: per-item commute, max_commute_min, sort=commute, within_budget, computed after the SQL filters (§5) · after P2-6, P1-4 → 022-destination-search
- [x] **P2-8** `page()` on favorites and collection items with listing visibility (rented shown, archived hidden) and the matching frontend src/lib update (§5) · after P2-5 → 020-saved-pagination
- [x] **P2-9** Public users: GET /api/users/{id} (PublicUser, no email or phone), GET /api/users/{id}/listings, GET /api/me/listings?status= for landlords (§4) · after P2-5 → 023-public-users
- [x] **P2-10** PATCH /api/account accepts `{ name?, phone? }`; GET /api/session returns phone and avatar_url (null until P4-3) (§4) · after P1-2 → 010-account-phone-avatar
- [x] **P2-11** PATCH /api/admin/users/{id}/role, admin only, ends the user's sessions (§4) · after P1-1, P1-3 → 013-admin-user-role
- [x] **P2-12** Keep v1 /api/housing-option endpoints as deprecated aliases: `Deprecation` header and the v1 response shape (§2) · after P2-5 → 025-housing-option-aliases

## P3 — Amenities
- [x] **P3-1** Amenity admin POST / PATCH / DELETE (admin only, 409 on duplicate key or amenity in use); migration 0004 + GET /api/amenities already done in 008-amenity-catalogue-read (§6) · after P0-1, P1-3 → 011-amenity-admin-crud
- [x] **P3-2** Listings take `amenity_ids` (400 `unknown_amenity`, replace the set in one transaction) and support the all-of `amenities=` filter (§6) · after P3-1, P2-6 → 026-listing-amenities

## P4 — Images
- [x] **P4-1** StorageDriver plus LocalDiskStorage and the sharp pipeline (auto-rotate, strip EXIF, 3 WebP sizes), with MEDIA_ROOT / MEDIA_BASE_URL config (§7) · after P0-2 → 006-image-storage-pipeline
- [x] **P4-2** Migration 0005 (image_url → storage_key, dimensions); upload / delete / reorder endpoints; image URLs built at response time; publish requires ≥ 1 image (§7) · after P4-1, P2-4 → 024-listing-images
- [x] **P4-3** PUT /api/account/avatar reusing the image pipeline (§4, §7) · after P4-1, P2-10 → 014-account-avatar-upload
- [x] **P4-4** Avatar follow-ups: `updateRole` (PATCH /api/admin/users/{id}/role) returns the real `avatar_url` instead of `NULL AS avatar_url`; add the 404 to PUT /api/account/avatar in openapi.ts (review notes from 013/014) · after P2-11, P4-3 → 016-avatar-followups

## Human only (not factory jobs)
- Answer the plan's §9 open questions before the jobs that hit them: tenant → landlord self-upgrade (P1-2, P2-11), whether archive is final (P2-4), image limit (P4-2). The spec-writer will stop with NEEDS-INPUT if they're still open.
- Apply each merged migration to Supabase yourself; the factory never runs SQL against it.
- VM ops for §7: Nginx `/media`, separate disk, nightly backup, weekly orphan-file cleanup.
