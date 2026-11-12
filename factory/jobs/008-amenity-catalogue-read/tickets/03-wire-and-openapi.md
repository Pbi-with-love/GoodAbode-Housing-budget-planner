# 03: Wire the module and document it in OpenAPI
**Blocked by:** 02
**ACs:** AC9, AC10, AC11
**Files:** modify `backend/src/app.ts`, `backend/src/openapi.ts` (append only); create `backend/tests/unit/amenities/amenities.openapi.test.ts`
**Done when:**
- [ ] `app.ts`: import from `./modules/amenities/index.js`, add `// --- Amenities wiring ---` (repo, service, controller) and `app.use(createAmenitiesRouter(amenitiesController));` before the 404 handler.
- [ ] `openapi.ts`: new `registry.register('CatalogueAmenity', z.object({ id: uuid, key: string, name: string, category: z.enum([...5 values]), icon: z.string().nullable() }))` placed after the existing `AmenitySchema` (do not touch that one or the User schema), and a `registry.registerPath` for `get /api/amenities`, tag `Amenities`, 200 `z.array(CatalogueAmenity)` with `headers: { 'Cache-Control': { description: 'max-age=3600', schema: { type: 'string' } } }`, 500 with `ErrorSchema` if other paths do so.
- [ ] Test (write first): `openApiDocument.paths['/api/amenities']` is defined and has `get`.
- [ ] `grep -rnw "requireRole" backend/src/modules/amenities` prints nothing; no edits under `modules/auth`, `modules/user`, `modules/housing`.
- [ ] `npm run build` and `npx vitest run` pass in `backend/`.
