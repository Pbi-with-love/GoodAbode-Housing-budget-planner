# Grill: 010 account phone + avatar_url (P2-10)

CodeGraph: unavailable (MCP server failed to connect). Local checkout is outdated; main's shape taken from the
orchestrator prompt, `factory/jobs/004`, `007`, `009` specs and `docs/API-PLAN-02.md` §4.

## Settled
- Which fields does `User` gain? → `phone: string | null`, `avatar_url: string | null` → API-PLAN-02 §4 `UserSchema` (lines 75-83).
- PATCH body shape? → `{ name?, phone? }` → API-PLAN-02 §4 table line 99; backlog P2-10.
- avatar_url value in this job? → always `null`; P4-3 (`PUT /api/account/avatar`) builds it from `avatar_key` → backlog P2-10 "null until P4-3", P4-3 line 39.
- Columns exist? → migration 0003 on main adds nullable `users.phone text`, `users.avatar_key text` → orchestrator prompt; no new migration.
- Session cache to invalidate after PATCH? → none; job 004 removed Redis from auth, `authenticate` reads the DB each request → `factory/jobs/004-session-lifecycle/spec.md` AC2. A PATCH is visible on the next `GET /api/session`.
- Parallel job 009 owns `authenticate.ts`, `AuthService.authenticate()`, `app.ts`; this job must not touch them; in `openapi.ts` only the `User` schema and `/api/account` path → orchestrator prompt.
- Frontend keeps working: `frontend/src/lib/auth.ts` ignores unknown keys; account page sends `{ name }`, still valid → orchestrator prompt.
- Phone exposure: only in the caller's own `User` (session, login/register, PATCH response). `PublicUser` (P2-9) has no phone → API-PLAN-02 §4 lines 85-90.

## Assumed
- **avatar_url is `NULL AS avatar_url` in SQL, not built from `avatar_key`.** Why: nothing writes `avatar_key`, so a
  builder would be dead, untested code; building it needs the media storage (`publicUrl`) injected into the auth/user
  layer, which means wiring in `app.ts` (off-limits here); and P4-3 owns the URL format. P4-3 swaps `NULL` for
  `avatar_key` plus the URL build in the same 4 SQL sites.
- **Phone format:** input is a string or `null`. String is trimmed; `''` after trim → `null` (clear). Otherwise only an
  optional leading `+`, digits, spaces, `-`, `(`, `)`; 6–15 digits total (E.164 max); max 30 chars. Stored as trimmed
  input, no normalisation. Any failure → 400 `Phone number is invalid.`. Non-string (e.g. number) → 400.
- **Clearing phone:** both `null` and `''` clear it (forms naturally send `''`).
- **Partial update:** omitted field → unchanged. `name` keeps `NameSchema` (no `null`). Body with neither `name` nor
  `phone` (`{}`, or only unknown keys, which Zod strips) → 400 `Provide name or phone to update.`. Not a no-op 200:
  that would need an extra read query and hides client bugs.
- **Rename** `updateName` → `updateAccount` in repository, service, controller (3 methods + 1 route line + tests). The
  old name would lie once it writes phone; churn is ~10 lines. `UpdateProfileSchema` keeps its name (still accurate).
- **Repository update** uses postgres.js' dynamic helper `${this.sql(fields)}` over the Zod-parsed object (keys can only
  be `name`/`phone`, Zod drops absent optional keys), so one query handles any subset including `phone = NULL`.
- Response of PATCH: 200 full `User` (same shape as session), as today.

## Alternatives considered
- Build avatar_url from avatar_key now via config `mediaBaseUrl` → dead code until P4-3 and may not match P4-3's storage URL; no.
- `null` only to clear phone (reject `''`) → frontend inputs send `''`; would force client-side mapping; no.
- Normalise phone to E.164 → needs a country default or a library; not asked; no.
- Empty body → 200 with current user → extra SELECT, silent no-op; no.
- Fixed SQL with `COALESCE`/`CASE WHEN provided` instead of `sql(fields)` → longer, two extra params; kept as fallback if the repository test mock can't handle the helper call.
- Keep name `updateName` → misleading; rename cost is tiny.
- Map `avatar_url: null` in TypeScript per call site instead of SQL → more call sites (repo methods + login + session); SQL is one token each.

## Open
None.
