ESCALATE

## Why
All three round-1 reviews (security, code, api) pass, and review-code.md shows evidence for AC1 to AC8. The diff is additive and small (222+/10-, 8 files). There is no new dependency, and no CI, auth or migration file is touched. The job still cannot merge without a human, because every housing read now selects `h.owner_id/status/deposit/available_from/published_at`. Those columns come from job 001's `0003_user_roles_listing_lifecycle.sql`, which no one has applied to the live Supabase DB yet. The VM deploys itself from the repo, so merging early makes housing list/get, POST/PUT, favorites, collection items and `/api/distance` return 500. The spec asks the approver to escalate this. In addition, the behaviour-changing `## Assumed` items in grill.md were never confirmed by a human: `owner.name` becomes public, `listing_count` counts published listings only, and `avatar_url` is always null.

## What the human should check
- Apply `0003_user_roles_listing_lifecycle.sql` (job 001) to the live DB, after a dry run on a copy, **before** merging this branch. Then confirm `housing_options` has `owner_id, status, deposit, available_from, published_at` and that `housing_options_owner_id_idx` exists.
- Confirm that exposing `owner.name` on every listing is intended (§4 PublicUser). Also confirm that `listing_count` should count only published listings and that `avatar_url` should stay `null` until phase 4.
- Note the pre-existing visibility gap that review-security.md raised: once 0003 is applied, anonymous callers see draft listings, now labelled `status: 'draft'` with their owner attached (`housing.controller.ts:52-58`, `destination.controller.ts:29`). It is out of scope here; make sure P2-3 is scheduled.
- Expect up to 5 minutes of Redis-cached `housing:list` / `housing:<id>` entries without the new keys right after deploy (accepted in the spec).
- The SQL was checked only through a fake `sql` and has never run against Postgres. Smoke-test `GET /api/housing-option` after deploy.

Skills: none
