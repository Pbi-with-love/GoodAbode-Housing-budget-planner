VERDICT: PASS

## Required
None. Checked: ids in path; 401/403/404/409 as §1; errors `{ error, code }` with snake_case codes (`amenity_not_found`, `amenity_key_taken`, `amenity_name_taken`, `amenity_in_use`, `key_immutable`); response shape `{ id, key, name, category, icon }` matches plan AmenitySchema (icon nullable); no existing field renamed or removed, GET unchanged and still public, frontend `src/lib/` reads no changed field; `openapi.ts` registers POST/PATCH/DELETE with bearer security and all status codes; no private fields exposed.

## Optional
- `backend/src/openapi.ts` (~line 380): body schemas are re-declared by hand instead of reusing the module Zod schemas; they can drift. Fine for now.
- PATCH/POST with no JSON body (`req.body` undefined) returns 400 `bad_request` with a Zod type message, not a field-specific one. Consistent with other endpoints.
- 400 `key_immutable` is checked after the UUID check, so a non-UUID id with `key` returns 404. Harmless.

Skills: none (independent review)
