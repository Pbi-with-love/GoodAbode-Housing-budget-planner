# 06: Housing module — CRUD only

**What to build:** Full CRUD for housing options with nested location, images, and amenities. Multi-table transactions on create/update. No budget awareness in this ticket — responses return raw housing options without summary enrichment. Budget-aware responses are added in ticket #07.

Endpoints (no authentication required):
- `GET /api/housing-option` → 200 with `{ options: [...] }` (list all)
- `GET /api/housing-option?id=<uuid>` → 200 with `{ options: [single] }` (get one)
- `POST /api/housing-option` → 201 with `{ options: [created] }`
- `PUT /api/housing-option` → 200 with `{ options: [updated] }`
- `DELETE /api/housing-option?id=<uuid>` → 204

Housing module (`src/modules/housing/`):
- `housing.model.ts` — HousingOption type (id, location: Location, name, rent, utilities, internet, bedrooms, bathrooms, size_m2, description, housing_type, images: HousingImage[], amenities: Amenity[]), HousingImage type (id, housing_id, image_url, display_order), Amenity type (id, name), HousingDraft, HousingImageDraft, AmenityDraft. Method: total() = rent + utilities + internet (rounded to cents).
- `housing.schema.ts` — Zod schemas: name (required non-empty), location (nested object with full validation), rent (required, > 0, max 1M), utilities (optional, default 0, >= 0, max 1M), internet (optional, default 0, >= 0, max 1M), bedrooms (non-negative int), bathrooms (non-negative int), size_m2 (> 0), description (optional), housing_type (enum: studio, private_apartment, shared_apartment, family_apartment), images (array of {image_url, display_order}), amenities (array of {name}). Update schema requires id (UUID).
- `housing.repository.ts` — HousingRepository class:
  - list(): fetch all with JOIN to locations, then load images + amenities per option
  - get(id): single option with full nested data
  - create(draft): transaction — generate ID, insert/get location, insert housing, replace images + amenities, commit, fetch back
  - update(draft): transaction — lock location row (FOR UPDATE), update location, update housing, replace images + amenities, commit, fetch back
  - delete(id): delete by ID (cascades to images and amenity associations)
- `housing.service.ts` — HousingService class: list(), get(id), create(body), update(body), delete(id). Wraps repository with validation and error handling.
- `housing.controller.ts` — HousingController class. For now, returns raw options wrapped in `{ options: [...] }`. The `user_id` query param is accepted but ignored until ticket #07.
- `housing.routes.ts` — mounts the 4 endpoints

This is the most complex repository due to multi-table transactions and nested data assembly. Reference the Rust implementation carefully: `backend/src/repositories/housing.rs`, `backend/src/handlers/housing.rs`, `backend/src/services/housing.rs`, `backend/src/validation/housing.rs`.

**Blocked by:** 03-location-module

**Status:** ready-for-agent

- [ ] GET /api/housing-option returns all housing options with nested location, images, amenities
- [ ] GET /api/housing-option?id=<uuid> returns a single housing option
- [ ] GET /api/housing-option?id=<unknown> returns 404
- [ ] POST /api/housing-option creates housing with location, images, amenities in a transaction (201)
- [ ] POST /api/housing-option validates all required fields (name, location, rent, bedrooms, bathrooms, size_m2, housing_type)
- [ ] POST /api/housing-option validates housing_type enum (rejects "private-apartment", accepts "private_apartment")
- [ ] POST /api/housing-option defaults utilities and internet to 0 when omitted
- [ ] PUT /api/housing-option updates all fields including nested location, images, amenities
- [ ] PUT /api/housing-option requires id in the request body
- [ ] DELETE /api/housing-option?id=<uuid> deletes the housing option (204)
- [ ] Images are stored with display_order (0-based, from array index)
- [ ] Amenities are created if new (INSERT or get existing by name)
- [ ] All numeric values rounded to cents
