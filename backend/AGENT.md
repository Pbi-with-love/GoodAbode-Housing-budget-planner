---
name: rust-backend
description: Rust coding guidelines for the axum + tokio backend. MUST use when writing or modifying Rust code in the backend directory.
---

# Rust Backend Patterns (axum + tokio)

Apply these patterns when writing Rust code in `backend/`.

## Error Handling

Define one application-wide `AppError` (using `thiserror`) that implements `IntoResponse`. Handlers and services return `Result<T, AppError>`:

```rust
use axum::{http::StatusCode, response::{IntoResponse, Response}, Json};

#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("not found: {0}")]
    NotFound(String),
    #[error("bad request: {0}")]
    BadRequest(String),
    #[error(transparent)]
    Sqlx(#[from] sqlx::Error),
    #[error(transparent)]
    Internal(#[from] anyhow::Error),
}

pub type Result<T> = std::result::Result<T, AppError>;

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        let status = match &self {
            AppError::NotFound(_) => StatusCode::NOT_FOUND,
            AppError::BadRequest(_) => StatusCode::BAD_REQUEST,
            _ => StatusCode::INTERNAL_SERVER_ERROR,
        };
        // Log internal errors; never leak internals to the client
        if status.is_server_error() {
            tracing::error!(error = ?self, "request failed");
        }
        (status, Json(serde_json::json!({ "error": self.to_string() }))).into_response()
    }
}

pub async fn get_user(db: &PgPool, id: Uuid) -> Result<User> {
    sqlx::query_as!(User, "SELECT id, email, created_at FROM users WHERE id = $1", id)
        .fetch_optional(db)
        .await?
        .ok_or_else(|| AppError::NotFound("user not found".to_string()))
}
```

Never panic in library code or request handlers. Reserve `.unwrap()` / `.expect()` for compile-time guarantees and startup-time config validation.

## SQLx Patterns

**Never use `SELECT *`** — always list columns explicitly. This keeps queries stable when columns are added, which matters during rolling deploys where old and new versions run against the same schema:

```rust
// Correct
sqlx::query_as!(User, "SELECT id, email, created_at FROM users WHERE id = $1", id)

// Wrong — breaks when columns are added
sqlx::query_as!(User, "SELECT * FROM users WHERE id = $1", id)
```

Use batch operations to avoid N+1:

```rust
// Preferred — single query with ANY
sqlx::query_as!(User, "SELECT id, email, created_at FROM users WHERE id = ANY($1)", &ids[..])
    .fetch_all(db)
    .await?
```

Use transactions for multi-step operations (`let mut tx = db.begin().await?; ... tx.commit().await?;`). Parameterize all queries — never build SQL with `format!`.

Prefer the compile-time checked macros (`query!`, `query_as!`) and keep the `.sqlx/` offline metadata up to date (`cargo sqlx prepare`).

## JSON Handling

Prefer `Box<serde_json::value::RawValue>` over `serde_json::Value` when storing/passing JSON without inspecting it:

```rust
pub struct Task {
    pub args: Option<Box<serde_json::value::RawValue>>,
}
```

Only use `serde_json::Value` when you need to inspect or modify the JSON.

## Serde Optimizations

```rust
#[derive(Serialize, Deserialize)]
pub struct Task {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub parent_task: Option<Uuid>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub tags: Vec<String>,
    #[serde(default)]
    pub priority: i32,
}
```

Use `#[serde(default)]` on new fields so older clients/payloads still deserialize.

## Async & Concurrency

Never block the async runtime. Use `spawn_blocking` for CPU-intensive or blocking work:

```rust
let result = tokio::task::spawn_blocking(move || expensive_computation(&data)).await?;
```

**Mutex selection**: Prefer `std::sync::Mutex` (or `parking_lot::Mutex`) for protecting data. Only use `tokio::sync::Mutex` when the lock must be held across `.await` points. Never hold a `std` mutex guard across an `.await`.

Use bounded `tokio::sync::mpsc` channels to get backpressure. Avoid `std::thread::sleep` in async contexts — use `tokio::time::sleep`.

Spawned tasks (`tokio::spawn`) must handle their own errors (log them) and should respect a shutdown signal (`CancellationToken` or `tokio::sync::watch`) so graceful shutdown works.

## Module Structure & Visibility

- Use `pub(crate)` instead of `pub` when possible
- Place new code in the appropriate crate/module based on functionality
- Route handlers go in `api/` (or `src/routes/`), organized by domain (`users`, `orders`, ...)
- Shared types, errors, and utilities go in the common/core crate (`common/` or `src/common/`)
- Keep handlers thin: parse input → call a service/repository function → map to a response. Put business logic and SQL outside the handler.

## Code Navigation

Always use rust-analyzer LSP for go-to-definition, find-references, and type info. Do not guess at module paths.

## Observability

Use `tracing` (not `println!` / `log`) for all logging. Add `#[tracing::instrument(skip(db))]` to important service functions and skip large or sensitive arguments. Add `tower_http::trace::TraceLayer` at the router level for request logs.

## Axum Handlers

Destructure extractors directly in function signatures. Keep body-consuming extractors (`Json`, `Form`, `Bytes`) **last**:

```rust
async fn update_task(
    State(state): State<AppState>,
    Path((project_id, task_id)): Path<(Uuid, Uuid)>,
    Query(pagination): Query<Pagination>,
    Json(payload): Json<UpdateTask>,
) -> Result<Json<Task>> { ... }
```

Share dependencies (DB pool, config, clients) through a single `AppState` (`#[derive(Clone)]`, wrap heavy fields in `Arc`) and inject it via `.with_state(state)` rather than many separate `Extension` layers.

Apply cross-cutting concerns (auth, timeouts, CORS, compression, tracing) as `tower` layers on the router, not inside each handler.