# 02: Auth & User module (register, login, logout, session)

**What to build:** A user can register an account, log in, retrieve their session, and log out — all through HTTP endpoints with bearer token authentication. This ticket builds both the User entity (model, schema, repository) and the Auth module (session management, password hashing, token lifecycle) as a single vertical slice.

Endpoints:
- `POST /api/auth/register` → 201 with `{ user, access_token, token_type: "Bearer", expires_at }`
- `POST /api/auth/login` → 200 with same shape
- `POST /api/auth/logout` → 204 (auth required)
- `GET /api/session` → 200 with `{ id, name, email, created_at }` (auth required)

User module (`src/modules/user/`):
- `user.model.ts` — User type (id, name, email, created_at), UserCredentials type (includes password_hash)
- `user.schema.ts` — Zod schemas for registration input (name: 1-100 chars, email: trimmed/lowercased/validated, password: 8-128 chars)
- `user.repository.ts` — UserRepository class: createUser(name, email, passwordHash), getUserCredentials(email)

Auth module (`src/modules/auth/`):
- `auth.model.ts` — AuthSession type (user, access_token, token_type, expires_at)
- `auth.schema.ts` — Zod schemas for login input (email, password), registration input (name, email, password)
- `auth.repository.ts` — AuthRepository class: createSession(userId, tokenHash), getUserForToken(tokenHash), deleteSession(tokenHash)
- `auth.service.ts` — AuthService class: register(), login(), authenticate(token), logout(token), issueSession(user). Password hashing with Argon2id. Token generation (64 random bytes → hex). Token storage as SHA256 hash. 30-day session expiry.
- `auth.controller.ts` — AuthController class: register(), login(), logout(), getSession()
- `auth.routes.ts` — mounts the 4 endpoints

Middleware (`src/middleware/`):
- `authenticate.ts` — extracts Bearer token from Authorization header, calls authService.authenticate(), attaches user to request. Returns 401 on missing/invalid token: `{ "error": "Session was not found or has expired." }`

Request/response JSON shapes must match the Rust backend exactly. Duplicate email on register returns 409. Generic "Email or password is incorrect." on login failure (same message for wrong email and wrong password).

The Rust backend (`backend/`) is read-only reference — specifically `backend/src/handlers/session.rs`, `backend/src/services/session.rs`, `backend/src/repositories/session.rs`, `backend/src/validation/session.rs`, `backend/src/models/user.rs`.

**Blocked by:** 01-foundation

**Status:** ready-for-agent

- [ ] POST /api/auth/register creates a user and returns AuthSession with 201
- [ ] POST /api/auth/register with duplicate email returns 409
- [ ] POST /api/auth/register validates name (1-100), email (format), password (8-128)
- [ ] POST /api/auth/login returns AuthSession with 200
- [ ] POST /api/auth/login with wrong credentials returns 400 "Email or password is incorrect."
- [ ] POST /api/auth/logout with valid token returns 204 and invalidates the session
- [ ] POST /api/auth/logout without token returns 401
- [ ] GET /api/session with valid token returns the user object
- [ ] GET /api/session with expired/invalid token returns 401
- [ ] Passwords are hashed with Argon2id (not stored in plaintext)
- [ ] Tokens are stored as SHA256 hashes in the database
- [ ] Sessions expire after 30 days
