# Social media backend v1

Implementation spec for review. The [community API contract](../API-PLAN-02.md#10-community-api-contract-social_media-v1) defines all 23 community endpoints, permissions, errors, pagination and response shapes. The [migration](../../backend/migrations/0010_social_media.sql) supplies their storage. This feature also covers listing-only inquiries and live updates for community views and the existing private inbox.

## Stack and integration

| Component | Choice and purpose |
| --- | --- |
| HTTP | Node.js 22, TypeScript, Express 5, Zod and the existing OpenAPI registry. Register group/member and post/comment routes through app.ts. |
| Storage | PostgreSQL with postgres.js. Reuse sessions, users, listings, chat and migrations 0008–0010. Generate feed cursors from the database timestamp at full precision. |
| Live transport | Add Socket.IO 4 on the existing HTTP listener, WebSocket transport only, path `/api/social/socket.io`. Browsers use a compatible Socket.IO client. |
| Cross-instance events | Add the Socket.IO Redis adapter using dedicated Redis publisher/subscriber connections with bounded backoff. Keep the existing fail-fast cache client independent. |
| Proxy and testing | Nginx HTTP/1.1 upgrade headers and Vite WebSocket proxy for the exact socket path. Vitest, Supertest, socket.io-client and disposable PostgreSQL/Redis. |

## HTTP and transaction boundaries

1. Build group and membership routes first. Use the group row as the common lock for membership mutations, transfers and deletion. Lock before permission checks, demote before promoting, and return the readable group on a retry whose target already owns it. Protect group edits and membership-sensitive content writes against concurrent removal or role changes within their transaction. Return the committed representation.
2. Build feeds, posts and comments with the section 10 read/write matrix. Batch author, membership and count lookups for list pages. Cover deletion after leaving a group, group and platform moderation, and the distinction between an open-group reader and a contributor.
3. For listing inquiries, resolve listing visibility and owner on the server when creating/reusing the conversation. Preserve the existing direct ID/email and matching legacy listing+recipient forms. Keep listing ownership stable through the write or recheck before commit. Section 10 defines mismatch, missing owner and self-inquiry errors. Preserve existing message retry deduplication.

## WebSocket contract

A screen loads its initial state and performs writes through REST. The socket tells connected screens which REST resources changed. For example, committing a comment invalidates both its comment thread and the post summary so another reader sees the new comment count.

- Connect over WSS in production using Socket.IO handshake `auth: {token}` and an explicit allowlist of browser origins. Authenticate against the existing session store before joining any room. Keep tokens out of URLs, logs and broadcasts. Retain only the session hash for subsequent read-only validity checks. Recheck on subscription and at least every 30 seconds, closing expired/revoked sessions or sessions that cannot be verified. Background checks must not extend session lifetime.
- Server automatically joins the authenticated user's private room. Client controls are `subscribe` and `unsubscribe`, with a typed target such as `{kind:"group", id:"<uuid>"}`, `{kind:"post", id:"<uuid>"}`, or `{kind:"feed"}`. Validate target existence and REST visibility; acknowledge success only once the room is joined. Clients cannot name raw rooms, subscribe to another user's inbox, or perform domain writes over the socket.
- Server event `social.changed` carries a versioned invalidation, for example `{v:1,event_id:"<uuid>",resource:"comment",action:"created",id:"<comment>",post_id:"<post>",group_id:null}`. Omit inapplicable fields. Use one event ID across its audiences. Payloads contain IDs and operation only. REST supplies text, author data and viewer-specific fields.
- Group create/edit/delete invalidates the directory (feed subscription), group view and affected personal group lists. Membership or ownership changes invalidate the group's member list, directory counts and affected users' private views. Post changes invalidate the general or group feed, post view and author's list. Comment changes invalidate the post view, its feed summary and author's post list. Group/post deletion uses a parent deletion event to discard dependent views; capture routing IDs before the cascade. For deleted groups, clients viewing a post in that group must also subscribe to its group, and refresh personal lists on directory deletion events.
- Conversation creation/reuse with a real state change and newly persisted private messages invalidate only the two participants' inboxes via their private rooms. Read/hide events go only to the acting user's sessions. Exclude message text, recipient details and listing titles. A duplicate message retry or ownership no-op produces no new invalidation.
- Publish only after PostgreSQL commits. Redis Pub/Sub and sockets deliver best-effort hints. A crash between commit and publish can lose a hint. Clients subscribe and wait for acknowledgement before fetching; a hint during a fetch schedules another fetch. Coalesce bursts. Refetch visible data on reconnect, tab focus, server `social.resync`, and at least every 60 seconds while active. Refresh paginated lists from the head on resync to account for edits and deletions. This provides convergence without event replay or another SQL table. [Socket.IO delivery guarantees](https://socket.io/docs/v4/delivery-guarantees/)
- When Redis is unavailable, continue serving REST and local invalidations. Expose degraded fan-out status; after Redis reconnects, resubscribe and send local clients `social.resync`. Use deployment-specific channel prefixes. Termination stops accepting sockets, disconnects clients and closes dedicated Redis connections. Set proxy idle timeout above heartbeat interval plus timeout. [Redis adapter](https://socket.io/docs/v4/redis-adapter/)

## Release checks

| Test | Passing outcome |
| --- | --- |
| HTTP contract | Exercise all 23 routes through Express, including unknown fields, pagination ties, role boundaries and cascade deletes. OpenAPI reflects the routes, response bodies and error codes. |
| Concurrent transactions | Two database connections race transfers, joins/removals and moderation. Exactly one owner survives. Retry after a lost response returns 200. No unauthorized write or event on rollback. |
| Private inbox | A listing-only request reaches its current owner. Existing direct and legacy clients work. A retry persists one message; a third user receives no inbox hints. |
| End-to-end live updates | Connect two real socket clients to separate backend processes sharing test PostgreSQL and Redis. Commit a post/comment via HTTP, observe the right audience and read back committed state. Verify deletion and personal-list refresh. |
| Recovery | Disconnect a client during edits and deletes, interrupt Redis, and restart one server. Reconnect/refetch yields the same view as a clean REST read. A committed HTTP write still succeeds during the outage. |
| Session and capacity | Reject invalid origins, tokens and arbitrary room names. Close revoked sessions within the specified bound. Bound handshake time, sockets per user/IP, subscriptions per socket, control-message rate, payload size and slow-client queues. Record connects, auth failures, fan-out errors and reconnects without logging secrets. |
| Release | Verify WebSocket upgrade through the proxy, compile TypeScript and run backend Vitest on isolated services. Record the observed notification latency for a two-instance smoke run. |

## Implementation order

After spec approval, Terra writes contract and integration tests first, then implements the REST slices, listing compatibility, live transport and proxy wiring. Astra reviews the complete diff, test integrity and failure scenarios. The implementation uses the approved section 10 and migration 0010 from the current working tree. Stage those prerequisites explicitly on the feature branch and keep unrelated local edits separate. Applying SQL to shared Supabase and publishing the backend remain deployment actions.

The proposed client integration covers the wire contract and a test client. Product UI, push notifications for offline devices, presence indicators and group chat are separate features.
