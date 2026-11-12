VERDICT: PASS

CodeGraph: unavailable (used Grep/Read)

## Commands
- `npm run build` (backend, worktree) → exit 0
- `npx vitest run` (backend) → 35 files, 273 passed
- `rg -nw requireRole backend/src/modules/amenities` → no output
- `git diff --name-only main...HEAD` → nothing under modules/auth, modules/user, modules/housing
- Migration SQL read only, never run.

## Acceptance criteria
- AC1 ✅ controller test (200 + items); route has no auth middleware in `amenities.routes.ts`/`app.ts`; model/SELECT yield exactly id,key,name,category,icon. No supertest route test (spec allows unit only).
- AC2 ✅ `amenities.controller.test.ts` "list sets cache header, 200 and the items"
- AC3 ✅ `amenities.repository.test.ts` (one call, `FROM amenities ORDER BY category, name`, rows passed through)
- AC4 ✅ controller test "rejects when the service rejects"; controller has no try/catch; Express 5 forwards to errorHandler
- AC5 ✅ `migrations.test.ts` constraints test; SQL has NOT NULL on key/category, UNIQUE(key), key regex CHECK, 5-value category CHECK
- AC6 ✅ by reading: row_number() over (PARTITION BY base ORDER BY created_at, id); rn>1 or empty base gets `<base|amenity>_<8 hex of id>`; category set to 'basic'; both done before SET NOT NULL. `created_at` exists on amenities (schema.md). Test asserts order and the fallback expression.
- AC7 ✅ by reading: BEFORE INSERT trigger fills key when NULL via `amenity_key_from_name`; NOT NULL is checked after BEFORE triggers, so v1 `INSERT INTO amenities (id, name) ... ON CONFLICT (name) DO UPDATE` (housing.repository.ts:306, :384) still works; on conflict the existing row's key is untouched.
- AC8 ✅ ADD COLUMN IF NOT EXISTS, CREATE OR REPLACE FUNCTION x2, DROP TRIGGER IF EXISTS, 3x DROP CONSTRAINT IF EXISTS before ADD, BEGIN/COMMIT, "Do not apply" header replaced. Constraint name `amenities_key_key` matches the one 0003's inline `UNIQUE` generates, so the drop/re-add is safe after 0003.
- AC9 ✅ `amenities.openapi.test.ts`; `CatalogueAmenity` registered, 200 array with Cache-Control header.
- AC10 ✅ see commands.
- AC11 ✅ see commands.

## Required
None.

## Optional
- `docs/database/schema.md` was not updated: the file is untracked and absent from the worktree, so it cannot be in this branch's diff. Does not block (doc only, no AC). The approver should have a human add `key`, `category`, `icon` to the amenities block.
- Edge in `0004_amenity_catalogue.sql` backfill: if some rows already have a non-null `key` (e.g. hand-set after 0003) and a NULL-key row slugs to the same value, the UNIQUE add fails and the transaction rolls back loudly (no data loss). Fine for the expected state (all keys NULL); a human applying it should check `SELECT count(*) FROM amenities WHERE key IS NOT NULL` first.
- Lean: `amenities.openapi.test.ts` imports unused `vi` (-1 token). `AMENITY_CATEGORIES` in model is used only for the type; fine.
- Escalate: migration 0004 must be applied by a human; correctness rests on this read-through.

Skills: ponytail:ponytail-review ✅
