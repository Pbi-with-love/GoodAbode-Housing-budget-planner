ESCALATE

## Why
The work itself looks ready. All three round-1 reviews (security, code, api) are PASS. AC1 to AC8 are evidenced in build.md and review-code.md: 220 tests pass, the build passes and both `rg` checks give the expected output. The diff is small (+260/-53), has no migration, no new dependency and no CI change. It still has to escalate because it changes authentication and sessions (API-PLAN-02 §3, P1-1): it removes the Redis session cache, adds sliding renewal and adds in-process cleanup that deletes expired session rows. Several `## Assumed` items in grill.md change behaviour, and no human has confirmed them.

## What the human should check
- You accept one DB round trip to Supabase on every authenticated request, in place of a Redis hit. When a session needs renewal, an extra UPDATE also runs.
- You accept sliding renewal with no absolute cap. A token used at least once every 30 days never expires (see review-security Optional 1).
- You accept that when `renewSession` fails, that request returns 500 even though the session is valid. There is no try/catch, by design.
- You accept cleanup running inside the API process, at startup and then every 24 h on each instance. It deletes rows from `auth_sessions` where `expires_at < NOW()` on the live DB. There is no index on `expires_at` or `user_id`.
- `revokeAllSessions` has no caller yet. P2-11 depends on it.
- Old `session:<hash>` Redis keys are no longer read, and they expire on their own within 15 minutes.

Skills: none
