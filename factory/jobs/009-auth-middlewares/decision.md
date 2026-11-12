ESCALATE

## Why
All nine acceptance criteria are evidenced, all three round-1 reviews (security, code, api) are PASS, and the diff is small (153 insertions, 11 deletions). The change edits authentication and role middleware (optional auth, requireAuth, requireRole) and changes the 401 code for a bad token. This is an always-escalate area, so a human should decide.

## What the human should check
- `backend/src/middleware/authenticate.ts`: the malformed-header rule (`Basic x` or `Bearer ` gives 401 `session_invalid`; absent or empty header means anonymous). This is grill assumption A1, which no human confirmed.
- `backend/src/middleware/authenticate.ts`: `requireRole` returns 401 when `req.user` is missing and 403 `forbidden` when the role is not allowed.
- `backend/src/modules/auth/auth.service.ts:69`: every invalid or expired token now gives `code: 'session_invalid'` instead of `unauthorized`. The reviewers found no frontend or test code that matches on the old code.
- Nothing is wired into any route yet (AC8 is clean), so there is no new exposure until P1-4 and P1-5.

Skills: none
