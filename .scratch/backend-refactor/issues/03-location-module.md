# 03: Location module (full CRUD)

**What to build:** Full CRUD for locations — create, list all, get by ID, update, and delete. No authentication required. Coordinate validation enforced. Delete returns a user-friendly error when a housing option references the location.

Endpoints:
- `GET /api/locations` → 200 with array of locations (newest first)
- `GET /api/locations/:id` → 200 with single location
- `POST /api/locations` → 201 with created location
- `PUT /api/locations/:id` → 200 with updated location
- `DELETE /api/locations/:id` → 204

Location module (`src/modules/location/`):
- `location.model.ts` — Location type (id, address, city, postal_code, country, latitude, longitude), LocationDraft type
- `location.schema.ts` — Zod schemas: address, city, postal_code, country (required non-empty strings), latitude (-90..90), longitude (-180..180). Accepts string or number for coordinates.
- `location.repository.ts` — LocationRepository class: list(), get(id), create(draft), update(id, draft), delete(id)
- `location.service.ts` — LocationService class: wraps repository, converts missing record to NotFound error, catches FK constraint (Postgres error code 23503) on delete and returns user-friendly message "Location is referenced by a housing option..."
- `location.controller.ts` — LocationController class
- `location.routes.ts` — mounts the 5 endpoints

Request/response JSON shapes must match the Rust backend exactly. Reference: `backend/src/handlers/location.rs`, `backend/src/services/location.rs`, `backend/src/repositories/location.rs`, `backend/src/validation/location.rs`, `backend/src/models/location.rs`.

**Blocked by:** 01-foundation

**Status:** ready-for-agent

- [ ] GET /api/locations returns all locations ordered by creation date (newest first)
- [ ] GET /api/locations/:id returns a single location
- [ ] GET /api/locations/:id with unknown ID returns 404
- [ ] POST /api/locations creates and returns the location with 201
- [ ] POST /api/locations validates all required fields (address, city, postal_code, country)
- [ ] POST /api/locations validates latitude range (-90..90) and longitude range (-180..180)
- [ ] PUT /api/locations/:id updates and returns the location
- [ ] PUT /api/locations/:id with unknown ID returns 404
- [ ] DELETE /api/locations/:id returns 204
- [ ] DELETE /api/locations/:id that is referenced by housing returns 400 with user-friendly message
