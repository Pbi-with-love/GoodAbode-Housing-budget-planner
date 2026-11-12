VERDICT: PASS

No endpoint, response, status code or error shape changes. The 401 message `Session was not found or has expired.` is unchanged, renewal is silent, and login still returns `expires_at` once. The frontend only parses `expires_at` at login (`frontend/src/lib/auth.ts:16,45`) and never acts on it, so sliding renewal breaks nothing.

## Required
None.

## Optional
- A revoked session now returns 401 on the next request instead of up to 15 minutes later. This is the intended change, and the frontend already handles 401.

Skills: none (independent review)
