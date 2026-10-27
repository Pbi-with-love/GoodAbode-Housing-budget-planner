# 04: Redis — session token caching

**What to build:** Session token lookups are cached in Redis so that authenticated requests don't hit the database on every call. Redis acts as a read-through cache in front of the auth_sessions table. The database remains the source of truth.

Behavior:
- On `authenticate(token)`: check Redis first (key: `session:{tokenHash}`). If found, return the cached user. If miss, query the database, cache the result in Redis with 15-minute TTL, return the user.
- On `logout(token)`: delete from both the database AND Redis.
- If Redis is down: fall back to database-only lookups (degrade gracefully, don't crash).

Cache key pattern: `session:<sha256_token_hash>` → serialized JSON of the User object.

This modifies `auth.service.ts` to add cache-aside logic around the existing `authenticate()` and `logout()` methods. No new endpoints. No API behavior change — purely a performance optimization.

**Blocked by:** 02-auth-user-module

**Status:** ready-for-agent

- [ ] First authenticated request queries DB and caches the result in Redis
- [ ] Second authenticated request with same token is served from Redis (no DB query)
- [ ] Logout deletes the session from both Redis and the database
- [ ] After logout, the cached token no longer authenticates
- [ ] Cache entries expire after 15 minutes (TTL)
- [ ] If Redis is unavailable, authentication still works via database fallback
