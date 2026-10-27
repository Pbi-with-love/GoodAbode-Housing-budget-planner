# 09: OpenAPI documentation

**What to build:** Auto-generated OpenAPI/Swagger documentation served at `/swagger-ui`, built from the existing Zod schemas using `@asteasolutions/zod-to-openapi`. All 16 API endpoints are documented with request/response schemas and the bearer auth security scheme.

Implementation:
- Create an OpenAPI registry that registers all Zod schemas from each module
- Define all 16 route definitions with request bodies, query parameters, path parameters, and response schemas
- Configure bearer_auth security scheme (HTTP Bearer)
- Mark auth-required endpoints (logout, session, budget CRUD) with the security requirement
- Generate the OpenAPI document and serve it via swagger-ui-express at `/swagger-ui`
- Serve the raw JSON spec at `/api-doc/openapi.json`

OpenAPI metadata (matching the Rust backend):
- Title: "Housing Budget API"
- Version: "1.0.0"
- Description: "API for housing, locations, budgets, and user sessions"
- Tags: Authentication, Locations, Budget, Housing

All 16 endpoints to document:
- Authentication (4): register, login, logout, get session
- Locations (5): list, get, create, update, delete
- Budget (3): get, upsert, delete
- Housing (4): list/get, create, update, delete

Reference: `backend/src/routes.rs` (the OpenApi derive macro shows every path, schema, and tag).

**Blocked by:** 02-auth-user-module, 03-location-module, 05-budget-module, 06-housing-crud, 07-housing-budget-summary

**Status:** ready-for-agent

- [ ] /swagger-ui serves the Swagger UI with all endpoints visible
- [ ] /api-doc/openapi.json returns the raw OpenAPI spec
- [ ] All 16 endpoints are documented with correct methods and paths
- [ ] Request body schemas match Zod validation schemas
- [ ] Response schemas match actual response shapes
- [ ] Bearer auth security scheme is defined
- [ ] Auth-required endpoints (logout, session, budget) show the security requirement
- [ ] Tags group endpoints correctly (Authentication, Locations, Budget, Housing)
