# Grill — 012-housing-session-budget (P1-4)

CodeGraph: used (index is of the stale `integrate_backend` checkout; main facts taken from jobs 003/009 build.md).

## Settled
1. Where does the budget user come from? → Only `req.user` set by the session middleware; `?user_id` is removed. → API-PLAN-02 §1 ("Remove every `user_id` param"), §2 row 3.
2. Anonymous GET → `budget_status: 'no_budget'`, no `remaining`/`over_by`. → §2 row 3; `summarize(option, undefined)` already does this (`housing.model.ts`).
3. Which middleware on `GET /api/housing-option`? → `createOptionalAuthMiddleware(authService)` from job 009 (`backend/src/middleware/authenticate.ts`, on main). → job 009 spec "Out of scope: Using optional auth on housing endpoints (P1-4)".
4. Invalid/expired/malformed token on the public GET → 401 `session_invalid`, not silent anonymous. → §3 item 2; job 009 optional-auth behaviour.
5. POST/PUT enrichment → `req.user` from `authenticate` (already on those routes), so the writer's own budget. → `housing.routes.ts:12-13`.
6. Field name is `budget_status` (job 003, merged). No rename work here.
7. Housing Redis cache (`housing:list`, `housing:<id>`) holds raw options only; enrichment runs after the cache, so no per-user data is cached. → `housing.service.ts`, `housing.controller.ts:19-41`.
8. Frontend must send the bearer token instead of `?user_id`, otherwise logged-in users on Explore silently lose budget badges. → `frontend/src/services/housingService.ts:63-72`, `ExplorePage.tsx:86,121`.

## Assumed
1. A leftover `?user_id=` (any value, valid or not) is ignored: no 400, no effect. Removing the param's parsing is the whole change; old clients keep working anonymously.
2. Frontend `listHousingOptions(session?: AuthSession | null)`: with a session it uses `authenticatedFetch`, without one plain `fetch(HOUSING_API)`. Only ExplorePage passes a session; HomePage and HousingPage keep calling it with no argument (they compute budget client-side or don't show it).
3. A stale stored session on Explore now makes the list fail with "Session was not found or has expired." instead of loading without badges. Matches §3; the budget fetch on the same page already fails the same way.
4. OpenAPI: drop `user_id` from GET/POST/PUT; GET gets `security: [{ bearer_auth: [] }, {}]` (optional) and a 401 response. Missing `security` on POST/PUT/DELETE is left for P1-5.
5. Frontend changes are in scope despite "keep inside housing module": the orchestrator's limit is about not touching the amenities module (job 011); the frontend housing service is the other half of this breaking change.
6. No `Deprecation` header: that belongs to the `/api/listings` rollout (§2 last line), not this job.

## Alternatives considered
- Treat invalid token as anonymous on the public GET: friendlier for stale sessions, but contradicts §3 and job 009's middleware. Rejected.
- Return 400 when `user_id` is sent: makes the break loud, but breaks old clients for no security gain. Rejected.
- Pass the session from HomePage too: no visible gain (HomePage computes within-budget from `fetchBudget`), more churn. Rejected.
- Make the controller read `req.user` via a new helper: one line inline is enough. Rejected.

## Open
None.
