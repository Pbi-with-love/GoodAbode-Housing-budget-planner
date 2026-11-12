VERDICT: PASS

## Commands
- `npm run build` (backend) → ok
- `npx vitest run` (backend) → 26 files, 212 passed
- `npm run lint` (frontend) → clean
- `npm run test:run` (frontend) → 22 files, 127 passed
- `npm run build` (frontend) → ok
- AC7 three `rg`/`git diff` commands → all print nothing

## Acceptance criteria
- AC1 ✅ `tests/unit/housing/housing.repository.test.ts` "maps lifecycle fields and the public owner"
- AC2 ✅ same file "maps a listing without owner, deposit or dates"
- AC3 ✅ same file "get and listByIds return the same fields" and "selects the owner without private user columns" (3 queries checked)
- AC4 ✅ `tests/unit/housing/housing.model.test.ts` summarize tests plus "keeps the lifecycle status next to budget_status"
- AC5 ✅ `tests/unit/openapi/openapi.test.ts` "documents PublicUser and the listing lifecycle fields"
- AC6 ✅ `frontend/src/lib/housing.test.ts` "accepts the listing lifecycle and owner fields"
- AC7 ✅ commands print nothing
- AC8 ✅ see Commands

## SQL read-through (not run against Postgres)
- `LEFT JOIN users u ON u.id = h.owner_id`: keeps listings with NULL owner. `users.name` exists (docs/database/schema.md). Only `u.name` is read.
- Count subquery is correlated on `h.owner_id`, uses `o` alias, so no clash with `h`. NULL owner gives 0, unused because owner maps to null. `COUNT(*)::int` returns a JS number. No aggregate in the outer query, so no GROUP BY is needed.
- `to_char(h.available_from, 'YYYY-MM-DD') AS available_from` returns NULL for NULL, matches the type.
- Columns match migration 0003 (`owner_id`, `status`, `available_from date`, `deposit numeric`, `published_at`). `deposit` is numeric so postgres.js gives a string; `pf()` handles it.
- `fetchOptions` (id and list) and `listByIds` select the same columns and go through the same `toHousingOption`, so the shape is the same.
- INSERT/UPDATE SQL untouched.

## Required
None.

## Optional
- `HousingRow` types `published_at/created_at/updated_at` as `string`, but postgres.js returns `Date`. Harmless (serializes to ISO), only a type lie. Not worth a change here.
- Test fixtures in favorites/collections/service tests were not updated for the new required fields. Tests are excluded from tsc and vitest does not type-check, so nothing fails.

## Notes for approver
- Deploy order from the spec still applies: migration 0003 must be on the live DB before merge, or every housing read returns 500. Not something the code can fix.

Skills: ponytail:ponytail-review ✅
