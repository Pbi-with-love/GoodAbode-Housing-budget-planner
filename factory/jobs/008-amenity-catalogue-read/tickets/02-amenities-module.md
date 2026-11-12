# 02: Amenities module with GET /api/amenities
**Blocked by:** none
**ACs:** AC1, AC2, AC3, AC4
**Files:** create `backend/src/modules/amenities/{amenities.model.ts,amenities.repository.ts,amenities.service.ts,amenities.controller.ts,amenities.routes.ts,index.ts}`, `backend/tests/unit/amenities/{amenities.repository,amenities.service,amenities.controller}.test.ts`
**Done when:**
- [ ] `npx vitest run tests/unit/amenities` passes; `npm run build` passes (inside `backend/`).
- [ ] Follow `modules/favorites` for style (class + arrow-function controller, `.js` import suffixes, no try/catch in controller).

**Interfaces (produces):**
- `amenities.model.ts`: `export const AMENITY_CATEGORIES = ['basic','kitchen','building','outdoor','safety'] as const;`
  `export interface Amenity { id: string; key: string; name: string; category: (typeof AMENITY_CATEGORIES)[number]; icon: string | null }`
- `AmenitiesRepository(sql: postgres.Sql)` with `list(): Promise<Amenity[]>`: `SELECT id, key, name, category, icon FROM amenities ORDER BY category, name`.
- `AmenitiesService(repo)` with `list(): Promise<Amenity[]>` delegating to the repo.
- `AmenitiesController(service)` with `list = async (_req, res)`: `res.set('Cache-Control', 'max-age=3600'); res.status(200).json(items)`.
- `createAmenitiesRouter(controller: AmenitiesController): Router` registers `GET /api/amenities`, no auth middleware.
- `index.ts` barrel exports the four classes/functions and the `Amenity` type.

Tests (write first):
- repository: mocked tagged-template sql resolves rows; `list()` returns them and sql is called once.
- service: `list()` returns what the mocked repo returns.
- controller: mock res with `set`, `status`, `json` (mockReturnThis); asserts `set('Cache-Control','max-age=3600')`, `status(200)`, `json(items)`; a rejecting service makes `list` reject (AC4).
