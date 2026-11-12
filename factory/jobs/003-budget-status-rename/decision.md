ESCALATE

## Why
The code is clean. All three round-1 reviews (security, code, api) PASS, AC1-AC5, AC7 and AC8 have evidence in build.md and review-code.md, and the diff is small (21 files, +102/-43). Two things still need a human. First, this is a breaking wire change: every housing summary response drops `status` and adds `budget_status`, with no alias. The frontend is updated in the same diff, but any old frontend bundle or other client that reads `status` will fail. The spec lists this as a risk, and the gate always escalates breaking API changes. Second, AC6 is not met as written: its `rg` command prints 18 lines instead of nothing. build.md and both code reviewers call this a regex flaw in the spec (no word boundary, so it matches `budget_status:`), not a code defect. Only a human can waive or correct an acceptance criterion.

## What the human should check
- You accept removing `status` from `GET/POST/PUT /api/housing-option`, the favorites list and collection items, with no transition alias. Browser tabs still running the old frontend will show "The server returned an invalid housing option." until they reload. Backend and frontend deploy together from one checkout (.gitlab-ci.yml:6-7).
- You accept AC6 as met in intent. Each of the 18 lines the literal command prints contains `budget_status`, and the `\b`-bounded variant prints nothing. Fix the AC6 regex in the spec template for future jobs.
- Optional, not this job: review-security.md flags an existing leak in backend/src/modules/housing/housing.controller.ts:24-25. `enrichOptions` takes the user from `req.query.user_id`, so `GET /api/housing-option?user_id=<victim>` exposes that user's `remaining`/`over_by`, from which their budget can be worked out. Schedule the fix in the §4/§5 job.

Skills: none
