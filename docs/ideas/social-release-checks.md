# Social realtime release check

`backend/tests/integration/social-release.test.ts` is opt-in. It creates its own PostgreSQL and Redis in the temp
directory, starts two `src/server.ts` processes without reading `backend/.env`, and removes everything afterwards.
It never touches the shared database.

From `backend/`:

```sh
SOCIAL_RELEASE_TEST=1 SOCIAL_RELEASE_NGINX_BIN=/path/to/nginx npx vitest run tests/integration/social-release.test.ts --disableConsoleIntercept
```

- Needs `redis-server` on `PATH` and PostgreSQL 17 binaries (`SOCIAL_RELEASE_PG_BIN`, default Homebrew's).
- Nginx: `SOCIAL_RELEASE_NGINX_BIN` (local binary built with PCRE) or `SOCIAL_RELEASE_NGINX_IMAGE=nginx:1.27-alpine`
  (Docker Desktop; this path has not been run). With neither, the Nginx case is reported as skipped.
- The shipped `frontend/nginx.conf` is used with only the listen address and the backend upstream rewritten.

## What it checks

1. Comment written over HTTP on process A arrives on a socket on process B; REST readback on B.
2. Edit and delete while disconnected are visible through REST after reconnect and resubscribe.
3. An authenticated outsider, connected to each process, gets no conversation or message events, cannot subscribe to
   the conversation or another user's room, and gets nothing from the messaging REST routes.
4. Raw upgrade through Nginx returns 101, and events arrive over that WebSocket from the other process.

Latency is measured from sending the comment POST to receiving the socket event, 20 sequential samples, on one
machine over loopback. It is not a production latency figure.

## Not covered

The Compose network (fixed proxy IP and `SOCIAL_TRUSTED_PROXY_IPS`), TLS, and any proxy in front of the container.
Redis outage fallback and session revocation are covered by `tests/social-realtime*.test.ts`.
