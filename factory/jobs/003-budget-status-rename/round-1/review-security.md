VERDICT: PASS

## Required
None.

## Optional
1. backend/src/modules/housing/housing.controller.ts:24-25 (pre-existing, not touched by this job). `enrichOptions` takes
   the user from `req.query.user_id`, not `req.user`. Case: `GET /api/housing-option?user_id=<victim uuid>` returns
   `remaining`/`over_by` for the victim, and `total + remaining` gives their budget amount. The rename keeps this path
   working as it did. README.md:156-158 still documents the `user_id` query. Fix it in the §4/§5 job: get the user
   from optional auth (`req.user`) and drop the query param.

## What I checked
- The diff is a pure key rename (`status` → `budget_status`) in `summarize()`, `HousingSummary`, one OpenAPI line,
  frontend `HousingOption`/`isHousingOption`, its readers, fixtures and README. No auth, session, Redis, SQL, upload
  or validation logic changed.
- The new key cannot overwrite or leak anything. It is written after `...option`, and `HousingOption` has no
  `budget_status` field. No new fields reach the client.
- Frontend: `housing-affordability--${option.budget_status}` (HousingAffordability.tsx:6) only gets values that
  passed `isHousingOption`'s enum check, so no class injection. No `dangerouslySetInnerHTML` and no URL handling added.
- No `.env`, secrets, `package.json` or lockfile changes. No new dependencies.
- AppError calls, error-handler, migrations and the `ErrorSchema` are not touched (job 002/001 boundaries are kept).

CodeGraph: used (housing controller, service and model; callers of `summarize`)

Skills: none (independent review)
