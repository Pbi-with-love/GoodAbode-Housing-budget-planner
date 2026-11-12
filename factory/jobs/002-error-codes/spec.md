# Machine-readable error codes and AppError.forbidden

## Problem
Error responses are `{ error }` only. API-PLAN-02 §1 requires `{ error, code }` on every error, and a 403 status for "logged in, not allowed". `AppError` has no 403 factory, and the error handler's invalid-JSON and 500 bodies have no code.

## Proposed behaviour
For every API client (§1 Conventions):
- Every error response body is `{ error: string, code: string }`. `error` keeps its current text, so the frontend (`frontend/src/lib/housing.ts:175`) still works unchanged.
- `AppError` stores a `code`. Each factory takes an optional second argument `code`. Without it, the factory uses its status default:

  | Factory | Status | Default `code` |
  | --- | --- | --- |
  | `badRequest` | 400 | `bad_request` |
  | `unauthorized` | 401 | `unauthorized` |
  | `forbidden` (new) | 403 | `forbidden` |
  | `notFound` | 404 | `not_found` |
  | `conflict` | 409 | `conflict` |
  | `internal` | 500 | `internal_error` |

- `toJSON()` returns `{ error: message, code }`.
- Error handler: invalid JSON → `400 { error: 'Invalid JSON', code: 'invalid_json' }`. Unhandled error → `500 { error: 'Internal server error', code: 'internal_error' }`.
- The unknown-route 404 (`app.ts:76`) gets `code: 'not_found'` through `AppError.notFound`, with no change to `app.ts`.
- OpenAPI `Error` schema (`openapi.ts:165`) gains a required `code: string`.

Existing call sites stay as they are; they get the default codes. Later v2 jobs pass specific codes (`listing_not_found`, `session_invalid`, …) as the second argument.

## Out of scope
- Specific codes at existing call sites, including `session_invalid` (§3 auth job).
- Using `forbidden` anywhere (role and ownership jobs).
- Frontend reading `code`.
- Other body-parser errors (413, 415) that return 500 today.
- `backend/migrations/` (job 001 owns it).

## Acceptance criteria
- [ ] AC1: `AppError.badRequest|unauthorized|notFound|conflict|internal('m')` have `statusCode` 400/401/404/409/500 and `code` `bad_request`/`unauthorized`/`not_found`/`conflict`/`internal_error`; `toJSON()` returns `{ error: 'm', code: <that code> }`.
- [ ] AC2: `AppError.forbidden('m')` has `statusCode` 403, `code` `forbidden`, and `toJSON()` `{ error: 'm', code: 'forbidden' }`.
- [ ] AC3: An explicit code wins over the default: `AppError.notFound('Listing not found', 'listing_not_found').toJSON()` equals `{ error: 'Listing not found', code: 'listing_not_found' }`.
- [ ] AC4: A POST with `Content-Type: application/json` and body `{bad` returns `400` with body exactly `{ error: 'Invalid JSON', code: 'invalid_json' }`.
- [ ] AC5: When a non-AppError reaches `errorHandler`, the response is `500` with body exactly `{ error: 'Internal server error', code: 'internal_error' }`.
- [ ] AC6: AppErrors thrown through routes return `{ error, code }`: `GET /api/distance` with no query → `400 { error: 'Provide housing_id or both latitude and longitude.', code: 'bad_request' }`; an unknown route → `404 { error: 'Not found', code: 'not_found' }`.
- [ ] AC7: `openApiDocument.components.schemas.Error` has properties `error` and `code`, both type `string`, and both listed in `required`.
- [ ] AC8: No call site outside `errors.ts`, `error-handler.ts` and `openapi.ts` changes in `backend/src/`, and `npm run build` plus `npx vitest run` pass in `backend/`.

## Risks
- Clients that compare a whole error body break (`toEqual({ error })`). The only known ones are the 4 assertions in `backend/tests/integration/destination.routes.test.ts`, which this job updates. The frontend reads only `error`.

## Test plan
- New `backend/tests/unit/shared/errors.test.ts`: AC1, AC2, AC3.
- New `backend/tests/unit/middleware/error-handler.test.ts`: call `errorHandler` with a stub `res` and a plain `Error` (silence `console.error` with `vi.spyOn`): AC5. Also an AppError with an explicit code is passed through.
- Modify `backend/tests/integration/destination.routes.test.ts`: add `code` to the 4 `toEqual` bodies (lines 61, 69, 78, 87 → `bad_request`, `not_found`, `not_found`, `bad_request`). Add the invalid-JSON case (AC4) and the unknown-route case (AC6).
- New `backend/tests/unit/openapi.test.ts`: AC7.
- Commands, inside `backend/` (run `npm ci` first in a fresh worktree): `npm run build` and `npx vitest run`. Frontend is untouched, so no frontend commands are needed.

Skills: superpowers:brainstorming ✅ · superpowers:writing-plans ✅
