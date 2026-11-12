# 02: Amenity validation, service and controller
**Blocked by:** 01
**ACs:** AC2, AC3, AC4, AC5, AC6, AC7, AC8 (409 part), AC12
**Files:**
- create `backend/src/modules/amenities/amenities.schema.ts`
- modify `backend/src/modules/amenities/amenities.service.ts`
- modify `backend/src/modules/amenities/amenities.controller.ts`
- create `backend/tests/unit/amenities/amenities.schema.test.ts`
- modify `backend/tests/unit/amenities/amenities.service.test.ts`
- modify `backend/tests/unit/amenities/amenities.controller.test.ts`
**Done when:**
- [ ] Every error case in spec "Proposed behaviour" maps to the listed status and `code`, proven by a service test
- [ ] Controller returns 201 / 200 / 204 and has no try/catch
- [ ] No import from `modules/auth`, `modules/user` or `modules/housing`
- [ ] `npm run build` and `npx vitest run` pass in `backend/`

**Interfaces:**
- Consumes: ticket 01 repository methods and `AmenityInput`, `AmenityFields`.
- Produces (schema): `CreateAmenityInput` (zod object), `UpdateAmenityInput` (zod object), `AmenityId` (`z.string().uuid()`).
- Produces (service, class `AmenitiesService`): `create(body: unknown): Promise<Amenity>`, `update(id: string, body: unknown): Promise<Amenity>`, `delete(id: string): Promise<void>` (plus existing `list`).
- Produces (controller, class `AmenitiesController`, arrow props like `list`): `create` (201 + json), `update` (200 + json, id from `req.params.id`), `delete` (204, `send()`).

Values pinned by the spec:
- `key`: string, `min(1).max(50)`, regex `/^[a-z0-9_]+$/`. `name`: `trim().min(1).max(100)`. `category`: `z.enum(AMENITY_CATEGORIES)`. `icon`: `trim().min(1).max(100).nullable()`, optional on create with default `null`.
- `UpdateAmenityInput`: `name`, `category`, `icon` all optional (same rules); unknown keys ignored (no `.strict()`).
- Error codes: `amenity_not_found` 404, `amenity_key_taken` 409, `amenity_name_taken` 409, `amenity_in_use` 409, `key_immutable` 400, Zod failure 400 `bad_request` with `parsed.error.errors[0]!.message`, empty patch 400 message `Nothing to update.`
- Messages (copy): `Amenity was not found.` · `An amenity with this key already exists.` · `An amenity with this name already exists.` · `The amenity is still used by a listing.` · `The amenity key cannot be changed.`

- [ ] **Step 1: Write failing tests.**
  - `amenities.schema.test.ts`: valid create `{ key: 'washing_machine', name: ' Washing machine ', category: 'building' }` parses with `name 'Washing machine'`, `icon null`; rejects `key 'Wi-Fi'`, `key ''`, 51-char key, `name '  '`, 101-char name, `category 'garden'`. Update accepts `{ icon: null }`, `{}` (emptiness is the service's check).
  - `amenities.service.test.ts` (repo mocked with `vi.fn()`s):
    - `create passes icon null when omitted and returns the row`.
    - `create rejects an invalid body with 400 and never calls the repo`.
    - `create maps 23505 on amenities_key_key to 409 amenity_key_taken` (repo rejects `{ code: '23505', constraint_name: 'amenities_key_key' }`).
    - `create maps any other 23505 to 409 amenity_name_taken`.
    - `create rethrows non-unique errors unchanged` (`new Error('db down')` → same error).
    - `update merges over the current row`: `get` → `{ id, key: 'sauna', name: 'Sauna', category: 'building', icon: 'sauna' }`, body `{ icon: null }` → `repo.update(id, { name: 'Sauna', category: 'building', icon: null })`.
    - `update rejects a key property with 400 key_immutable` (body `{ key: 'sauna', name: 'X' }`), repo not called.
    - `update rejects an empty body with 400`, repo not called.
    - `update with a non-uuid id throws 404 amenity_not_found without calling the repo`; `update when get returns undefined throws 404`.
    - `update maps 23505 to 409 amenity_name_taken`.
    - `delete maps not_found → 404 amenity_not_found, in_use → 409 amenity_in_use, deleted → resolves`; non-uuid → 404, repo not called.
    - Assert codes via `expect(...).rejects.toMatchObject({ statusCode: 409, code: 'amenity_key_taken' })`.
  - `amenities.controller.test.ts`: `create` → `status(201)`, `json(row)`; `update` passes `req.params.id` and `req.body` → `status(200)`; `delete` → `status(204)`, `send()`; a rejecting service rejects the handler.

- [ ] **Step 2: Run** `npx vitest run tests/unit/amenities` → FAIL.

- [ ] **Step 3: Implement.**
  - Schema file holds only the three zod values.
  - Service: check `AmenityId.safeParse(id)` first; `key_immutable` check is `typeof body === 'object' && body !== null && 'key' in body`, before Zod; empty patch = none of `name`, `category`, `icon` is `!== undefined` after parse.
  - 23505 mapping: a local `isUniqueViolation(err): err is { code: string; constraint_name?: string }` in the service (do not import the private guard from `auth.service.ts`). Wrap only the repo write call.
  - Pass `AmenityInput` with `icon: parsed.icon ?? null`.

- [ ] **Step 4: Run** `npx vitest run tests/unit/amenities` → PASS, then `npm run build`.

- [ ] **Step 5: Commit** `feat: amenity create/update/delete service and controller`
