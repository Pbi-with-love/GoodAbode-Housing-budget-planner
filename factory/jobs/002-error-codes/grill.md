# Grill: 002-error-codes (P0-2)

CodeGraph: used (errors.ts, error-handler.ts, app.ts, AppError call sites).

## Settled
1. Error body shape? → `{ error: string, code: string }`, codes are snake_case (`listing_not_found`, `session_invalid`, `unknown_amenity`). → API-PLAN-02 §1 line 10, §3 line 48, §6 line 224.
2. Meaning of 403? → logged in but not allowed. → §1 line 11.
3. Can `error` be renamed or dropped? → No. Frontend reads `value.error` (`frontend/src/lib/housing.ts:175-177`); an extra `code` key does not break it. → orchestrator brief + code.
4. Where do error bodies come from? → Three places: `AppError.toJSON()` (`backend/src/shared/errors.ts:30`), the invalid-JSON literal (`backend/src/middleware/error-handler.ts:22`) and the 500 literal (`error-handler.ts:27`). The unknown-route 404 (`backend/src/app.ts:76`) goes through `AppError.notFound`, so it gets a code for free.
5. Do existing call sites need edits? → No. 40 `AppError.*(message)` call sites in `backend/src/` (`shared/query.ts`, `middleware/authenticate.ts`, `app.ts` and the auth, budget, collections, favorites, housing, location and destination modules) compile unchanged if `code` is an optional second argument.
6. Which existing tests break? → `backend/tests/integration/destination.routes.test.ts:61,69,78,87` use `toEqual({ error })` and must add `code`. Unit tests only check `statusCode`/`message` with `toBe`/`toMatchObject`, so they still pass.
7. OpenAPI? → `ErrorSchema` (`backend/src/openapi.ts:165-170`) has only `error`; add a required `code`. Every error response already references `ErrorSchema`.
8. Does `code` on AppError clash with the Postgres `err.code` checks (`auth.service.ts:31,146`, `location.service.ts:53`)? → No. Those checks look for `'23505'`/`'23503'` on errors coming from the repository, and default AppError codes never take those values.

## Assumed
1. Default codes per status: 400 `bad_request`, 401 `unauthorized`, 403 `forbidden`, 404 `not_found`, 409 `conflict`, 500 `internal_error`. Invalid JSON: `invalid_json`.
2. API: every factory takes `(message: string, code = '<default>')`. `code` is a plain `string`, not a union type: later v2 jobs add specific codes and a union would make each of them edit `errors.ts`.
3. `AppError.internal()` and the handler's unhandled-500 body both use `internal_error`, so clients see one code for 500.
4. This job assigns no specific codes at existing call sites (for example, `session_invalid` in `authenticate.ts`). The request says "default per status". The §3 auth job adds `session_invalid`, because it also has to tell a missing token apart from an invalid one.
5. `code` is required in OpenAPI `ErrorSchema`, because the server now always sends it.
6. No frontend change. The frontend ignores `code` until a later job needs it.

## Alternatives considered
- Derive `code` from `statusCode` in `toJSON()` with no stored field: less code, but there would be no way to pass specific codes like `listing_not_found`. Not chosen.
- A `ErrorCode` string-union type: type-safe, but every later job would have to edit `errors.ts`, and nothing asks for it. Not chosen.
- Give specific codes to every existing call site now: scope creep, and the right codes depend on the v2 endpoint redesign. Not chosen.
- Treat other body-parser errors (413 too large, 415 charset) as 4xx with codes: they fall through to 500 today, which is a separate pre-existing bug and outside this request. Not chosen; listed as out of scope.

## Open
None.

Skills: superpowers:brainstorming ✅ · superpowers:writing-plans ✅
