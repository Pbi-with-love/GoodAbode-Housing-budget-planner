# 01: Foundation — scaffold, infrastructure, shared utilities

**What to build:** A working Express 5 TypeScript server that starts, connects to PostgreSQL (via postgres.js) and Redis (via node-redis), and returns structured JSON error responses on unknown routes. All tooling works: dev server with nodemon+tsx, TypeScript compilation with strict mode, vitest runs. The domain-modular directory structure is in place with empty module directories ready for feature tickets.

Specifically:
- `package.json` with all dependencies (express, postgres, redis, zod, @asteasolutions/zod-to-openapi, swagger-ui-express, argon2, vitest, tsx, nodemon, typescript, supertest)
- `tsconfig.json` with strict mode, noUncheckedIndexedAccess, ESM/NodeNext modules
- `vitest.config.ts` configured for the `tests/` directory structure
- `.env.example` with DATABASE_URL, DATABASE_MAX_CONNECTIONS, REDIS_URL, PORT, HOST
- `src/infrastructure/database.ts` — postgres.js connection pool from DATABASE_URL
- `src/infrastructure/redis.ts` — node-redis client from REDIS_URL
- `src/shared/errors.ts` — AppError class with static factories: badRequest(400), unauthorized(401), notFound(404), conflict(409), internal(500). JSON shape: `{ "error": "message" }`
- `src/shared/utils.ts` — roundToCents() utility
- `src/shared/types.ts` — shared TypeScript types
- `src/middleware/error-handler.ts` — central error handler mapping AppError to HTTP responses
- `src/app.ts` — Express app assembly, mounts error handler, JSON body parsing
- `src/server.ts` — entry point, boots infrastructure connections, starts listening
- Empty module directories: `src/modules/auth/`, `src/modules/user/`, `src/modules/budget/`, `src/modules/housing/`, `src/modules/location/`
- Empty test directories: `tests/unit/`, `tests/integration/`, `tests/e2e/`

The Rust backend (`backend/`) is read-only reference. Do not modify it.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Server starts and listens on configured PORT/HOST
- [ ] PostgreSQL connection pool initializes successfully
- [ ] Redis client connects successfully
- [ ] Unknown routes return `404 { "error": "Not found" }`
- [ ] Malformed JSON body returns `400 { "error": "..." }`
- [ ] AppError class has all 5 variants with correct HTTP status codes
- [ ] roundToCents(1500.559) returns 1500.56
- [ ] `npm run dev` starts the dev server with hot reload
- [ ] `npm run build` compiles TypeScript without errors
- [ ] `npm test` runs vitest (passes with no tests yet)
- [ ] All module and test directories exist
