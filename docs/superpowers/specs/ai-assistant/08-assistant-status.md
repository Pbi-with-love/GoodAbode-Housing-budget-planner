# 08 — Assistant status endpoint

Side: backend. Size: tiny. Additive only (new method, new route inside `src/modules/assistant/`).

## Why
The frontend should hide or disable the chat box when the chat model is not configured, instead of
learning it from a 503 after the user sends a message.

## Scope
- `GET /api/assistant/status`, **no auth**.
- Response `200` `{ "chat": boolean }`, where `chat` is `ChatService.enabled` (true when a `ChatModel` was created).
- Nothing else in the body: no model name, no key info, no embedding state.

## Tasks
1. `ChatController.status` — handler that responds `200` with `{ chat: this.service.enabled }`.
2. `createAssistantRouter` — register `router.get('/api/assistant/status', controller.status)` without `authenticate`.

## Tests (test-writer)
- Controller: `status` returns 200 `{ chat: true }` when the service is enabled and `{ chat: false }` when not.
- Routes: `GET /api/assistant/status` is reachable without an auth header (the authenticate middleware is not called)
  and returns the controller's body.

## Out of scope
Frontend use of the endpoint; caching headers; any change to existing routes or the 503 on `POST /chat`.
