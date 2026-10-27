# 08: Redis — housing query caching

**What to build:** Housing list queries are cached in Redis so that repeated reads skip the database. Cache is invalidated on any housing mutation (create, update, delete). This is a performance optimization with no API behavior change.

Behavior:
- On `list()` (no specific ID): check Redis first (key: `housing:list`). If found, return cached result. If miss, query database, cache in Redis with 5-minute TTL, return result.
- On `get(id)`: check Redis (key: `housing:<id>`). Cache miss → DB → cache with 5-min TTL.
- On `create()`, `update()`, `delete()`: invalidate all housing cache keys (delete `housing:list` and any `housing:<id>` keys).
- If Redis is down: fall back to database-only queries (degrade gracefully).

Cache key patterns:
- `housing:list` → serialized JSON of all housing options
- `housing:<uuid>` → serialized JSON of single housing option

Note: The cached data is raw HousingOption data. Budget-aware summary enrichment (from ticket #07) is computed AFTER cache retrieval, since it depends on the requesting user's budget which varies per request.

This modifies `housing.service.ts` to add cache-aside logic. No new endpoints.

**Blocked by:** 06-housing-crud

**Status:** ready-for-agent

- [ ] First housing list request queries DB and caches the result in Redis
- [ ] Second housing list request is served from Redis (no DB query)
- [ ] Creating a housing option invalidates the list cache
- [ ] Updating a housing option invalidates the list cache and the specific option cache
- [ ] Deleting a housing option invalidates the list cache and the specific option cache
- [ ] Cache entries expire after 5 minutes (TTL)
- [ ] If Redis is unavailable, housing queries still work via database fallback
- [ ] Budget summary enrichment is applied after cache retrieval (not cached per-user)
