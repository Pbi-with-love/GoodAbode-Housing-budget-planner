VERDICT: PASS

No endpoint, response or error shape changes. The diff is SQL migrations plus a text test. I found no `SELECT *` or `RETURNING *` on `users` or `housing_options` in `backend/src`, so applying 0003 adds columns without changing any current response.

## Required
None.

## Optional
1. Column names and types in 0003 match the plan: `role` enum, `phone`, `avatar_key` (served as `avatar_url`), `status` enum, `deposit`, `available_from` (a date, returned as YYYY-MM-DD) and `published_at`. The plan's `owner` is built from `owner_id`. The v1 `status` budget field is a computed value in `housing.model.ts:66`, not a column, so the new `housing_options.status` column does not collide with it. The phase-1/2 job must still do the `budget_status` rename.
2. 0004 and 0005 are unapplied and change no API until their phases ship. The spec lists the risk that a v1 create after 0003 produces `draft` rows with a NULL `owner_id`.

Skills: none (independent review)
