# Landlord housing workspace (/housing)

Date: 2026-12-05. Status: approved direction (option A), built by Sonnet (backend) + Antigravity neon-high (UI).

## Why

`/housing` today is one bare list for every role: title, status, address, price. Tenants already search in Explore, so the page helps no one. Landlords need a place to see what is live, what is blocking a draft, and which listings get interest. Research: `/private/tmp/claude-501/s/195597147133/scratchpad/housing-research.md` (Airbnb, Zillow Rental Manager, Rightmove, Vuokraovi/Oikotie, SpareRoom, HousingAnywhere).

## Decisions (user)

- Option A: `/housing` is the landlord workspace only.
- Tenants and signed-out visitors do not get a Housing page: hide "Housing" from their navigation and redirect `/housing` to `/explore` (signed-out visitors keep the Explore link; landlords who are signed out are sent to `/login` and back).
- Colour needs care (see Colour).

## Goals

1. Landlord `/housing` = "My listings": status tabs with counts (All, Draft, Published, Rented, Archived), "New listing" button, search by name/address.
2. Each listing card: cover photo (or a clear "Add photos" placeholder), title, status pill, total per month (rent + utilities + internet) with the breakdown, address, bedrooms / bathrooms / size / type on one line, "Available from", "Live since" (published_at) or "Last edited" (updated_at) for drafts, readiness checklist, interest stats, and only the actions the status allows.
3. Readiness checklist (client-side, from existing fields): photos ≥ 1, description, rent, size_m2, bedrooms, available_from, deposit set, ≥ 1 amenity. Show "Ready 6/8" with the missing items named. Only "photos ≥ 1" blocks Publish (the backend already rejects publish without an image, `409 listing_has_no_images`); the rest are warnings.
4. Interest stats per listing: saves (favourites), enquiries (conversations started about the listing), unread enquiries (conversations with unread messages for the landlord). Unread links to `/messages`.
5. Empty states: no listings yet (guide to create the first one), a tab with no listings, no photos.
6. Admin `/admin` keeps its dashboard and filters; it may reuse the new card component (owner name shown), without stats.

## Non-goals / anti-goals

- No per-listing views, charts, boosts, verification badges, "Let agreed" status (no data or schema for them).
- No change to Explore, the listing detail page, or the listing editor form beyond linking to it.
- Anti-goal: colour as the only signal (status must also be readable as text/icon), or new colours outside the palette.

## Backend (additive, Sonnet)

`GET /api/me/listings/stats` (authenticate, landlord or admin), returns the caller's own listings only:

```json
{ "items": [ { "listing_id": "uuid", "saves": 4, "enquiries": 2, "unread_enquiries": 1 } ] }
```

- saves = rows in `saved_housings` for the listing.
- enquiries = `message_conversations` with that `listing_id` where the landlord is a participant and has not hidden it (0009 `*_hidden`).
- unread_enquiries = of those, conversations with a message from the other participant newer than the landlord's `*_read_at` (same rule as `unreadCount`).
- One query (no N+1). Listings with zero counts are included with zeros. No migration expected; if an index is needed, add `0013`, idempotent and pasteable into the Supabase SQL editor.
- OpenAPI + tests on a disposable PostgreSQL. Existing endpoints unchanged.

## Colour (UI)

Use only Palette B variables in `frontend/src/index.css`, light and dark:

| Status | Pill | Text/icon |
|---|---|---|
| Published | `--ok-bg` / `--ok` | "Published" + check icon |
| Draft | `--surface-subtle` / `--text-muted` | "Draft" + pencil icon |
| Rented | `--accent-bg` / `--accent` | "Rented" + key icon |
| Archived | neutral, muted, dashed border | "Archived" + archive icon |

- Text and icons ≥ 4.5:1 on their background, borders ≥ 3:1, in both themes; verify with a contrast check and list the ratios.
- The terracotta primary is for the single main action per card (Publish on drafts, Edit otherwise); other actions are secondary/ghost or inside a "…" menu; destructive actions use `--danger`.
- Readiness bar: green when ready, amber/muted when missing items, never red for warnings only.
- Interest stats in neutral text with icons; unread uses the teal link colour with a dot, not red.

## Left to the builders

Layout details, component split, copy, icons, responsive breakpoints, card vs row density, and how the editor opens (existing form on the page or a route), as long as the above holds.

## Verification

Backend: build, vitest, integration tests on disposable PG. UI: build, lint, vitest; playwright-cli screenshots of landlord /housing (all tabs, empty state, draft with missing items, published with stats) at 1366 and 390, light and dark; tenant `/housing` redirects to `/explore` and the nav has no Housing link; contrast ratios reported.
