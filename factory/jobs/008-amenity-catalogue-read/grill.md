# Grill: amenity catalogue, read side

## Settled
- Scope: read side only; admin POST/PATCH/DELETE excluded (need requireRole, P1-3) -> feature request.
- Public endpoint, `Cache-Control: max-age=3600`, full catalogue -> API-PLAN-02 §6.
- `AmenitySchema` fields id, key (`^[a-z0-9_]+$`), name, category enum, icon nullable -> API-PLAN-02 §6.
- 0004 is unapplied, so amending it is allowed -> feature request.
- Fact: this checkout has no `backend/migrations/0004_amenity_catalogue.sql` (only 0002, 0003). 0003 (untracked) already
  adds `key text UNIQUE`, `category`, `icon` to `amenities`. The ticket therefore writes the whole file; every ADD uses
  `IF NOT EXISTS`, so it is a no-op for columns 0003 already added.
- Fact: v1 housing writes (`housing.repository.ts` ~L260 and ~L339) run `INSERT INTO amenities (id, name) ... ON CONFLICT (name)`.
  With `key` NOT NULL and no default these would fail with a 500.
- Fact: `housing.repository.ts` loads `Amenity {id, name}` for v1 responses; nothing there needs key/category.

## Assumed
- Backfill `key` = slug of `name`: lowercase, runs of non `[a-z0-9]` -> `_`, trim `_`. Empty slug or a duplicate slug
  (first row by `created_at, id` keeps the plain slug) gets `<slug or 'amenity'>_<first 8 hex chars of id>`. Non-ASCII
  letters (ä, ö) are dropped, not transliterated; admins can fix keys later.
- Backfill `category` = `'basic'` for every existing row (v1 data has no category). Column becomes `NOT NULL DEFAULT 'basic'`.
- v1 inserts keep working with NO change to housing code: a `BEFORE INSERT` trigger fills `key` from `name` when null,
  using the same slug function (with the id-suffix fallback against existing keys). Chosen over editing the v1
  repository to keep the v1 surface untouched; v1 is being replaced by listings in phase 2.
- Extra CHECK `key ~ '^[a-z0-9_]+$'` so the DB matches the §6 regex.
- Response is a bare JSON array of amenities, ordered `category, name`. §6 says "Full catalogue"; only listings use `page()`.
- No Redis cache: the HTTP header covers it and the table is tiny.
- No `amenities.schema.ts` (no input to validate in a read-only module); the Zod schema lives in `openapi.ts` only.
- OpenAPI schema is registered as `CatalogueAmenity` because the existing unregistered `AmenitySchema` (`{id,name}`) is used by v1 housing.

## Alternatives considered
- Change v1 repository to compute key in JS: more code in a module being retired, still needs collision handling in SQL. Rejected.
- Column DEFAULT for key: a default cannot read `name`. Rejected.
- Leave `key` nullable: violates the request. Rejected.
- `{ items: [] }` envelope: not in the plan. Rejected.
- Redis cache: not needed. Rejected.

## Open
None.
