VERDICT: PASS

Only error codes change: invalid or expired session gives 401 `session_invalid` (matches §3), missing token stays `unauthorized`, wrong role gives 403 `forbidden`. Error shape stays `{ error, code }` and the messages are unchanged. No endpoint, response shape or router change, so `openapi.ts` needs no update.

CodeGraph: unavailable (used Grep). A grep of `frontend/src` for `401`, `unauthorized`, `session_invalid` and `.code` found nothing, so the frontend does not branch on the 401 code or body. The change is not breaking.

## Required
None.

## Optional
1. Missing token returns `unauthorized` while §3 says "No token → anonymous". That is correct for requireAuth, because anonymous is handled by the optional middleware. Revisit once routes are wired in P1-4.

Skills: none (independent review)
