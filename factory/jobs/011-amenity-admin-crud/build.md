# Build — 011-amenity-admin-crud

## Round 1
- Summary: Admin write side for the amenity catalogue: repository get/create/update/delete (delete in `sql.begin`, `FOR UPDATE`, in-use check), Zod schema, service with 23505 mapping and PATCH merge, controller, admin-only routes (`authenticate` then `requireRole('admin')`), OpenAPI entries, `app.ts` passes `authenticate`.
- Tickets: 01 ✅ · 02 ✅ · 03 ✅
- TDD: AC8 RED repository tests failed with "repo.get is not a function" (and create/update/delete) → GREEN · AC2-AC7 RED service/schema/controller tests failed with "Cannot find module amenities.schema.js" and missing methods → GREEN · AC1/AC9/AC10 RED openapi tests failed (post/patch/delete undefined) and routes tests failed (no auth on router) → GREEN
- Verification: `npx vitest run` in backend → `Tests  364 passed (364)` (`Test Files  39 passed (39)`); `npm run build` → tsc, no errors; `git diff --name-only main` filtered for auth/user/housing/middleware/migrations → 0 files.
- Commits: `eb8e8dc feat: amenities repository get/create/update/delete` · `838a837 feat: amenity create/update/delete service and controller` · `a9c5467 feat: admin amenity routes and OpenAPI docs`
- Skipped / risks: Frontend, cache invalidation and FK change are out of scope per spec. Name-constraint name is unverified against the live DB (any non-key 23505 maps to name_taken). Delete's concurrent-link race returns 500 as the spec accepts.

Skills: superpowers:test-driven-development ✅ · ponytail:ponytail ✅ · superpowers:verification-before-completion ✅
