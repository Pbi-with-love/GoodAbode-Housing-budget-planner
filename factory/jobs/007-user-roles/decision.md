ESCALATE

## Why
All three round-1 reviews (security, code, api) are PASS, all ACs are evidenced, and the diff is small (110 lines, no migration, no new dependency, no breaking API change). It still touches roles and authentication: register now accepts a client-chosen `role` (landlord) and the session returns it. The grill.md `## Assumed` items were never confirmed by a human and they change behaviour (invalid role returns 400 instead of being ignored, exact-case matching, login and PATCH name also return role). The builder also did not load the TDD or verification-before-completion skills (`❌ not loaded`), although the red-to-green evidence and the reviewers' re-runs (276 tests pass, build clean) back the result.

## What the human should check
- Confirm that anyone may self-register as `landlord` (API-PLAN-02 §4 and §9 open question), and that `admin` can never be set through the API.
- Confirm the assumed behaviour: invalid role returns 400 `Role must be tenant or landlord.`, with no case folding and no silent downgrade to tenant.
- Optional: ask for a specific error code such as `invalid_role` (api review optional 1).
- The extra `role` field in login, session and PATCH name responses is acceptable to the frontend (it ignores unknown keys).

Skills: none
